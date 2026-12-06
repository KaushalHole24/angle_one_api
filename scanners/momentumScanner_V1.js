
// ================================
// IMPORTS
// ================================

const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

const {
  getMarketQuotes,
  sleep
} = require('../src/getStockQuote');


// ================================
// CONFIGURATION
// ================================

const CONFIG = {
  MIN_TRADED_VALUE: 20 * 10000000,
  MIN_PRICE_CHANGE: 1,
  MAX_SPREAD: 0.10,
  MIN_ATR_PERCENT: 0.8,
  MAX_ATR_PERCENT: 3,
  ATR_PERIOD: 14,
  BATCH_SIZE: 50,
  REQUEST_DELAY: 1100
};


// Match these names with your CSV headers

const COLUMNS = {
  TOKEN: "Token",
  SYMBOL: "Symbol",
  TRADED_VALUE: "AverageDailyTradedValue",

  HIST_TOKEN: "Token",
  HIST_TIMESTAMP: "timestamp",
  HIST_HIGH: "high",
  HIST_LOW: "low",
  HIST_CLOSE: "close"
};


// ================================
// FILE PATHS
// ================================

const OUTPUT_DIR = path.join(
  __dirname, '..', 'output'
);

const LIQUIDITY_FILE = path.join(
  OUTPUT_DIR, 'liquidity_summary.csv'
);

const HISTORICAL_FILE = path.join(
  OUTPUT_DIR, 'historical_data.csv'
);

const MOMENTUM_FILE = path.join(
  OUTPUT_DIR, 'momentum_summary.csv'
);


// ================================
// READ CSV
// ================================

function readCSV(filePath) {

  return new Promise((resolve, reject) => {

    const rows = [];

    const stream = fs.createReadStream(filePath);

    stream.on('error', reject);

    stream
      .pipe(csv())
      .on('data', row => rows.push(row))
      .on('end', () => resolve(rows))
      .on('error', reject);

  });

}


// ================================
// WRITE CSV
// ================================

function writeCSV(filePath, rows) {

  const headers = [
    "Symbol",
    "Token",
    "LTP",
    "PreviousClose",
    "Open",
    "PriceChangePercent",
    "GapPercent",
    "OpeningMomentumPercent",
    "ATR",
    "ATRPercent",
    "SpreadPercent",
    "AverageDailyTradedValue",
    "Direction",
    "Qualified",
    "RejectionReason"
  ];

  function escapeCSV(value) {

    const text = String(value ?? "");

    return `"${text.replace(/"/g, '""')}"`;

  }

  const lines = rows.map(row =>
    headers.map(header =>
      escapeCSV(row[header])
    ).join(',')
  );

  const content = [
    headers.join(','),
    ...lines
  ].join('\n');

  fs.writeFileSync(filePath, content, 'utf8');

}


// ================================
// FILTER LIQUID STOCKS
// ================================

function filterLiquidStocks(stocks) {

  return stocks
    .map(stock => ({

      Symbol: stock[COLUMNS.SYMBOL],

      Token: String(
        stock[COLUMNS.TOKEN] ?? ""
      ).trim(),

      AverageDailyTradedValue: Number(
        stock[COLUMNS.TRADED_VALUE]
      )

    }))
    .filter(stock =>

      stock.Token &&
      stock.Symbol &&
      Number.isFinite(
        stock.AverageDailyTradedValue
      ) &&
      stock.AverageDailyTradedValue >=
        CONFIG.MIN_TRADED_VALUE

    );

}


// ================================
// PRICE CHANGE PERCENTAGE
// ================================

function calculatePercentage(current, base) {

  if (
    !Number.isFinite(current) ||
    !Number.isFinite(base) ||
    current <= 0 ||
    base <= 0
  ) {
    return null;
  }

  return ((current - base) / base) * 100;

}


// ================================
// BID-ASK SPREAD
// ================================

function calculateSpread(quote) {

  const bid = Number(
    quote.depth?.buy?.[0]?.price
  );

  const ask = Number(
    quote.depth?.sell?.[0]?.price
  );

  if (
    !Number.isFinite(bid) ||
    !Number.isFinite(ask) ||
    bid <= 0 ||
    ask <= 0 ||
    ask < bid
  ) {
    return null;
  }

  const midPrice = (bid + ask) / 2;

  return ((ask - bid) / midPrice) * 100;

}


// ================================
// CALCULATE ATR (WILDER'S METHOD)
// ================================

function calculateATR(
  candles,
  period = CONFIG.ATR_PERIOD
) {

  if (candles.length < period + 1) {
    return null;
  }

  const trueRanges = [];

  for (let i = 1; i < candles.length; i++) {

    const high = candles[i].high;
    const low = candles[i].low;

    const previousClose =
      candles[i - 1].close;

    const trueRange = Math.max(

      high - low,

      Math.abs(high - previousClose),

      Math.abs(low - previousClose)

    );

    trueRanges.push(trueRange);

  }

  // Initial ATR

  let atr = trueRanges
    .slice(0, period)
    .reduce((sum, value) => sum + value, 0)
    / period;

  // Wilder's smoothing

  for (let i = period; i < trueRanges.length; i++) {

    atr = (
      (atr * (period - 1)) + trueRanges[i]
    ) / period;

  }

  return atr;

}


// ================================
// GROUP HISTORICAL CANDLES
// ================================

function groupHistoricalData(rows) {

  const historicalMap = new Map();

  const today = new Intl.DateTimeFormat(
    'en-CA',
    { timeZone: 'Asia/Kolkata' }
  ).format(new Date());

  for (const row of rows) {

    const token = String(
      row[COLUMNS.HIST_TOKEN] ?? ""
    ).trim();

    const timestamp =
      row[COLUMNS.HIST_TIMESTAMP];

    const candle = {

      timestamp,

      high: Number(row[COLUMNS.HIST_HIGH]),

      low: Number(row[COLUMNS.HIST_LOW]),

      close: Number(row[COLUMNS.HIST_CLOSE])

    };

    if (
      !token ||
      !timestamp ||
      !Number.isFinite(Date.parse(timestamp)) ||
      !Number.isFinite(candle.high) ||
      !Number.isFinite(candle.low) ||
      !Number.isFinite(candle.close) ||
      candle.low <= 0 ||
      candle.high < candle.low ||
      candle.close <= 0
    ) {
      continue;
    }

    // Exclude today's potentially incomplete
    // daily candle.
    // Assumes timestamps begin with the
    // exchange-local date in YYYY-MM-DD format.

    if (timestamp.slice(0, 10) >= today) {
      continue;
    }

    if (!historicalMap.has(token)) {

      historicalMap.set(token, new Map());

    }

    historicalMap.get(token).set(
      timestamp.slice(0, 10),
      candle
    );

  }

  for (const [token, candleMap] of historicalMap) {

    const candles = [...candleMap.values()];

    candles.sort(
      (a, b) =>
        Date.parse(a.timestamp) -
        Date.parse(b.timestamp)
    );

    historicalMap.set(token, candles);

  }

  return historicalMap;

}


// ================================
// ROUND NUMBERS FOR CSV
// ================================

function round(value) {

  return Number.isFinite(value)
    ? Number(value.toFixed(4))
    : "";

}


// ================================
// ANALYZE INDIVIDUAL STOCK
// ================================

function analyzeStock(stock, quote, candles) {

  const ltp = Number(quote.ltp);

  const previousClose = Number(quote.close);

  const open = Number(quote.open);


  // Price change from previous close

  const priceChangePercent =
    calculatePercentage(ltp, previousClose);


  // Opening gap

  const gapPercent =
    calculatePercentage(open, previousClose);


  // Price movement after market opening

  const openingMomentumPercent =
    calculatePercentage(ltp, open);


  // Bid-ask spread

  const spreadPercent =
    calculateSpread(quote);


  // ATR

  const atr = calculateATR(candles);

  const atrPercent =
    atr !== null && previousClose > 0
      ? (atr / previousClose) * 100
      : null;


  // Identify momentum direction

  let direction = "NEUTRAL";

  if (
    priceChangePercent !== null &&
    openingMomentumPercent !== null &&
    priceChangePercent >= CONFIG.MIN_PRICE_CHANGE &&
    openingMomentumPercent > 0
  ) {

    direction = "BULLISH";

  } else if (
    priceChangePercent !== null &&
    openingMomentumPercent !== null &&
    priceChangePercent <= -CONFIG.MIN_PRICE_CHANGE &&
    openingMomentumPercent < 0
  ) {

    direction = "BEARISH";

  }


  // Final qualification

  // const qualified =

  //   direction !== "NEUTRAL" &&

  //   spreadPercent !== null &&

  //   spreadPercent <= CONFIG.MAX_SPREAD &&

  //   atrPercent !== null &&

  //   atrPercent >= CONFIG.MIN_ATR_PERCENT &&

  //   atrPercent <= CONFIG.MAX_ATR_PERCENT;

  
  const rejectionReasons = [];
  
  if (direction === "NEUTRAL") {
    rejectionReasons.push("Weak directional momentum");
  }
  
  if (spreadPercent === null) {
    rejectionReasons.push("Spread unavailable");
  } else if (spreadPercent > CONFIG.MAX_SPREAD) {
    rejectionReasons.push("High bid-ask spread");
  }
  
  if (atrPercent === null) {
    rejectionReasons.push("ATR unavailable");
  } else {
  
    if (atrPercent < CONFIG.MIN_ATR_PERCENT) {
      rejectionReasons.push("Low ATR");
    }
  
    if (atrPercent > CONFIG.MAX_ATR_PERCENT) {
      rejectionReasons.push("High ATR");
    }
  
  }
  
  const qualified = rejectionReasons.length === 0;  


  return {

    Symbol: stock.Symbol,

    Token: stock.Token,

    LTP: round(ltp),

    PreviousClose: round(previousClose),

    Open: round(open),

    PriceChangePercent: round(priceChangePercent),

    GapPercent: round(gapPercent),

    OpeningMomentumPercent: round(
      openingMomentumPercent
    ),

    ATR: round(atr),

    ATRPercent: round(atrPercent),

    SpreadPercent: round(spreadPercent),

    AverageDailyTradedValue:
      stock.AverageDailyTradedValue,

    Direction: direction,

    Qualified: qualified ? "YES" : "NO",

    // Qualified: qualified ? "YES" : "NO",

    RejectionReason: rejectionReasons.join(" | ")

  };

}


// ================================
// MAIN MOMENTUM SCANNER
// ================================

async function runMomentumScanner(jwtToken) {

  console.log("\nStarting Momentum Scanner V1...");


  // STEP 1: Read liquidity summary

  const liquidityData = await readCSV(
    LIQUIDITY_FILE
  );

  console.log(
    `Total stocks: ${liquidityData.length}`
  );

  if (
    liquidityData.length > 0 &&
    !Object.values({
      token: COLUMNS.TOKEN,
      symbol: COLUMNS.SYMBOL,
      tradedValue: COLUMNS.TRADED_VALUE
    }).every(
      key => key in liquidityData[0]
    )
  ) {

    throw new Error(
      "Liquidity CSV headers do not match COLUMNS."
    );

  }


  // STEP 2: Filter liquid stocks

  const liquidStocks =
    filterLiquidStocks(liquidityData);

  console.log(
    `Liquid stocks: ${liquidStocks.length}`
  );


  // STEP 3: Read historical data

  console.log("Reading historical data...");

  const historicalData = await readCSV(
    HISTORICAL_FILE
  );

  if (
    historicalData.length > 0 &&
    ![
      COLUMNS.HIST_TOKEN,
      COLUMNS.HIST_TIMESTAMP,
      COLUMNS.HIST_HIGH,
      COLUMNS.HIST_LOW,
      COLUMNS.HIST_CLOSE
    ].every(key => key in historicalData[0])
  ) {

    throw new Error(
      "Historical CSV headers do not match COLUMNS."
    );

  }

  const historicalMap =
    groupHistoricalData(historicalData);


  // STEP 4: Fetch fresh market quotes

  const quoteMap = new Map();

  let failedBatches = 0;

  for (
    let i = 0;
    i < liquidStocks.length;
    i += CONFIG.BATCH_SIZE
  ) {

    const batch = liquidStocks.slice(
      i,
      i + CONFIG.BATCH_SIZE
    );

    console.log(
      `Fetching quotes: ${i + 1} - ${i + batch.length}`
    );

    try {

      const quotes = await getMarketQuotes(
        batch,
        jwtToken
      );

      for (const quote of quotes) {

        quoteMap.set(
          String(quote.symbolToken),
          quote
        );

      }

    } catch (error) {

      failedBatches++;

      console.error(
        "Quote batch failed:",
        error.message
      );

    }

    if (i + CONFIG.BATCH_SIZE < liquidStocks.length) {

      await sleep(CONFIG.REQUEST_DELAY);

    }

  }


  // STEP 5: Analyze stocks

  const results = [];

  let missingQuotes = 0;

  for (const stock of liquidStocks) {

    const quote = quoteMap.get(stock.Token);

    const candles =
      historicalMap.get(stock.Token) || [];

    if (!quote) {

      missingQuotes++;

      continue;

    }

    const result = analyzeStock(
      stock,
      quote,
      candles
    );

    results.push(result);

  }

  if (liquidStocks.length && !results.length) {

    throw new Error(
      "No market quotes available. CSV not overwritten."
    );

  }

  // Rejection Summary 
  
  const rejectionSummary = {};
  
  for (const stock of results) {
  
    if (stock.Qualified === "YES") {
      continue;
    }
  
    const reasons = stock.RejectionReason.split(" | ");
  
    for (const reason of reasons) {
  
      rejectionSummary[reason] =
        (rejectionSummary[reason] || 0) + 1;
  
    }
  
  }
  
  console.log("\nREJECTION ANALYSIS");
  console.log("-----------------------------");
  
  console.table(
    Object.entries(rejectionSummary)
      .map(([reason, count]) => ({
        Reason: reason,
        Stocks: count,
        Percentage:
          ((count / results.length) * 100)
            .toFixed(2) + "%"
      }))
      .sort((a, b) => b.Stocks - a.Stocks)
  );
  

  // STEP 6: Sort qualified stocks first,
  // then by absolute price movement

  results.sort((a, b) =>

    Number(b.Qualified === "YES") -
    Number(a.Qualified === "YES") ||

    Math.abs(b.PriceChangePercent) -
    Math.abs(a.PriceChangePercent)

  );


  // STEP 7: Identify shortlisted stocks

  const bullishStocks = results.filter(stock =>

    stock.Direction === "BULLISH" &&
    stock.Qualified === "YES"

  );

  const bearishStocks = results.filter(stock =>

    stock.Direction === "BEARISH" &&
    stock.Qualified === "YES"

  );


  // STEP 8: Generate CSV

  writeCSV(MOMENTUM_FILE, results);


  // STEP 9: Print summary

  console.log("\nMomentum Scanner Completed");

  console.log("-----------------------------");

  console.log(
    `Total analyzed: ${results.length}`
  );

  console.log(
    `Missing quotes: ${missingQuotes}`
  );

  console.log(
    `Failed batches: ${failedBatches}`
  );

  console.log(
    `Bullish candidates: ${bullishStocks.length}`
  );

  console.log(
    `Bearish candidates: ${bearishStocks.length}`
  );

  console.log(
    `Total qualified: ${
      bullishStocks.length + bearishStocks.length
    }`
  );

  console.log(
    `CSV generated: ${MOMENTUM_FILE}`
  );

  return {

    results,
    bullishStocks,
    bearishStocks,
    missingQuotes,
    failedBatches

  };

}


module.exports = {
  runMomentumScanner
};
