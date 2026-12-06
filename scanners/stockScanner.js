
const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");

const {
  getHistoricalData,
  getMarketQuotes,
  sleep
} = require("../src/getStockQuote");

// File paths
const INPUT_FILE = path.join(__dirname, '..', 'niftyData' , "Nifty500Tokens.csv");

const OUTPUT_DIR = path.join(__dirname, "../output");

const HISTORY_FILE = path.join(
  OUTPUT_DIR,
  "historical_data.csv"
);

const SUMMARY_FILE = path.join(
  OUTPUT_DIR,
  "liquidity_summary.csv"
);

const QUOTE_FILE = path.join(
  OUTPUT_DIR,
  "market_quotes.csv"
);

const TRADING_DAYS = 20;

// Read mapped Nifty 500 CSV
function readStocks() {
  return new Promise((resolve, reject) => {
    const stocks = [];

    fs.createReadStream(INPUT_FILE)
      .pipe(csv())
      .on("data", row => {
        const symbol = row["Company"];
        const tradingSymbol = row["TradingSymbol"];
        // const exchange = row ["Exchange"];
        const token = row["Token"];

        if (symbol && tradingSymbol && token) {
          stocks.push({
            Symbol: symbol.trim(),
            "TradingSymbol": tradingSymbol.trim(),
            Token: String(token).trim()
          });
        }
      })
      .on("end", () => resolve(stocks))
      .on("error", reject);
  });
}

// Indian market date formatter
function formatDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

// API date format: YYYY-MM-DD HH:mm
function apiDate(date, time) {
  return `${formatDate(date)} ${time}`;
}

// CSV writer
function escapeCSV(value) {
  if (value === null || value === undefined) return "";

  const text = String(value);

  return `"${text.replace(/"/g, '""')}"`;
}

function writeCSV(filePath, rows) {
  if (!rows.length) {
    fs.writeFileSync(filePath, "");
    return;
  }

  const headers = Object.keys(rows[0]);

  const content = [
    headers.map(escapeCSV).join(","),
    ...rows.map(row =>
      headers.map(key => escapeCSV(row[key])).join(",")
    )
  ].join("\n");

  fs.writeFileSync(filePath, content, "utf8");
}

// Calculate average volume and estimated traded value
function calculateStatistics(stock, candles) {

  // Keep the most recent 20 daily candles
  const recent = candles
    .slice()
    .sort((a, b) =>
      new Date(a.timestamp) - new Date(b.timestamp)
    )
    .slice(-TRADING_DAYS);

  if (!recent.length) return null;

  const totalVolume = recent.reduce(
    (sum, candle) => sum + candle.volume, 0
  );

  const totalEstimatedValue = recent.reduce(
    (sum, candle) => {
      const typicalPrice =
        (candle.high + candle.low + candle.close) / 3;

      return sum + typicalPrice * candle.volume;
    },
    0
  );

  return {
    Symbol: stock.Symbol,
    TradingSymbol: stock["Trading symbol"],
    Token: stock.Token,
    TradingDaysAvailable: recent.length,
    AverageDailyVolume: Math.round(
      totalVolume / recent.length
    ),
    AverageDailyTradedValue: Math.round(
      totalEstimatedValue / recent.length
    ),
    LatestHistoricalClose: recent[recent.length - 1].close
  };
}

// Extract best bid and ask from FULL quote
function calculateQuote(stock, quote) {

  const depth = quote.depth || {};

  const bestBid = depth.buy?.[0]?.price || 0;
  const bestAsk = depth.sell?.[0]?.price || 0;

  const bid = Number(bestBid);
  const ask = Number(bestAsk);

  const spreadPercent =
    bid > 0 && ask > 0
      ? ((ask - bid) / ((ask + bid) / 2)) * 100
      : null;

  return {
    Symbol: stock.Symbol,
    TradingSymbol: stock["Trading symbol"],
    Token: stock.Token,
    LTP: quote.ltp ?? "",
    Open: quote.open ?? "",
    High: quote.high ?? "",
    Low: quote.low ?? "",
    PreviousClose: quote.close ?? "",
    CurrentVolume: quote.tradeVolume ?? "",
    AveragePrice: quote.avgPrice ?? "",
    TotalBuyQuantity: quote.totalBuyQuantity ?? "",
    TotalSellQuantity: quote.totalSellQuantity ?? "",
    BestBid: bid || "",
    BestAsk: ask || "",
    SpreadPercent:
      spreadPercent === null
        ? ""
        : Number(spreadPercent.toFixed(4))
  };
}

// Main scanner
async function runScanner(jwtToken) {

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  console.log("Reading Nifty 500 stocks...");

  const stocks = await readStocks();

  console.log(`Total stocks found: ${stocks.length}`);

  if (!stocks.length) {
    throw new Error("No stocks found. Check the input CSV headers and path.");
  }

  // Fetch 45 calendar days to obtain approximately
  // 20 completed trading sessions.
  const now = new Date();
  const from = new Date(now);
  from.setDate(from.getDate() - 45);

  const fromDate = apiDate(from, "09:00");
  const toDate = apiDate(now, "15:30");

  const historicalRows = [];
  const statistics = [];

  console.log("\nFetching historical daily candles...");

  for (let i = 0; i < stocks.length; i++) {

    const stock = stocks[i];

    try {
      const candles = await getHistoricalData(
        stock,
        jwtToken,
        fromDate,
        toDate
      );

      if (candles.length) {

        for (const candle of candles) {
          historicalRows.push({
            Symbol: stock.Symbol,
            TradingSymbol: stock["Trading symbol"],
            Token: stock.Token,
            ...candle
          });
        }

        const stats = calculateStatistics(
          stock,
          candles
        );

        if (stats) statistics.push(stats);
      }

      console.log(
        `[${i + 1}/${stocks.length}] ${stock.Symbol} completed`
      );

    } catch (error) {
      console.error(
        `Historical error: ${stock.Symbol}:`,
        error.response?.data || error.message
      );
    }

    // Conservative spacing below the documented
    // historical limit of 3 requests per second.
    await sleep(1000);
  }

  writeCSV(HISTORY_FILE, historicalRows);

  console.log("\nHistorical data saved.");

  // Fetch market quotes in batches of 50
  console.log("\nFetching FULL market quotes...");

  const quoteRows = [];
  const stockMap = new Map(
    stocks.map(stock => [String(stock.Token), stock])
  );

  for (let i = 0; i < stocks.length; i += 50) {

    const batch = stocks.slice(i, i + 50);

    try {

      const quotes = await getMarketQuotes(
        batch,
        jwtToken
      );

      for (const quote of quotes) {

        const stock = stockMap.get(
          String(quote.symbolToken)
        );

        if (stock) {
          quoteRows.push(
            calculateQuote(stock, quote)
          );
        }
      }

      console.log(
        `Quote batch completed: ${i + 1} to ${Math.min(
          i + 50,
          stocks.length
        )}`
      );

    } catch (error) {
      console.error(
        "Quote API error:",
        error.response?.data || error.message
      );
    }

    // Quote endpoint: one request per second
    await sleep(1100);
  }

  writeCSV(QUOTE_FILE, quoteRows);

  // Combine historical statistics and market quote data
  const quoteMap = new Map(
    quoteRows.map(row => [String(row.Token), row])
  );

  const summary = statistics.map(stat => {

    const quote = quoteMap.get(String(stat.Token)) || {};

    return {
      ...stat,
      LTP: quote.LTP ?? "",
      CurrentVolume: quote.CurrentVolume ?? "",
      BestBid: quote.BestBid ?? "",
      BestAsk: quote.BestAsk ?? "",
      SpreadPercent: quote.SpreadPercent ?? ""
    };
  });

  // Sort by average traded value, highest first
  summary.sort(
    (a, b) =>
      b.AverageDailyTradedValue -
      a.AverageDailyTradedValue
  );

  writeCSV(SUMMARY_FILE, summary);

  console.log("\n==================================");
  console.log("SCANNER COMPLETED");
  console.log("==================================");

  // console.log("Historical data:", HISTORY_FILE);
  // console.log("Market quotes:", QUOTE_FILE);
  // console.log("Liquidity summary:", SUMMARY_FILE);

  console.log("Stocks processed:", stocks.length);
  console.log("Historical stocks:", statistics.length);
  console.log("Quote stocks:", quoteRows.length);
}

module.exports = { runScanner };
