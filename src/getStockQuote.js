const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '..', 'config', '.env')
});

const apiKey = process.env.API_KEY;
const localIP = process.env.LOCAL_IP;
const publicIP = process.env.PUBLIC_IP;
const macAddress = process.env.MAC_ADDRESS;

const axios = require('axios');
// const { getValidToken } = require('./authentication');

const BASE_URL = "https://apiconnect.angelone.in";

const HISTORICAL_URL =
  `${BASE_URL}/rest/secure/angelbroking/historical/v1/getCandleData`;

const QUOTE_URL =
  `${BASE_URL}/rest/secure/angelbroking/market/v1/quote`;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// const jwtToken = await getValidToken();

function createHeaders(jwtToken) {
  return {
    'X-PrivateKey': apiKey,
    'Accept': 'application/json',
    'X-SourceID': 'WEB',
    'X-ClientLocalIP': localIP,
    'X-ClientPublicIP': publicIP,
    'X-MACAddress': macAddress,
    'X-UserType': 'USER',
    'Authorization': `Bearer ${jwtToken}`,
    'Content-Type': 'application/json'
  }
}

// async function getHistoricalData(stock, jwtToken, fromDate, toDate) {

//   const payload = {
//     exchange: "NSE",
//     symboltoken: String(stock.Token),
//     interval: "ONE_DAY",
//     fromdate: fromDate,
//     todate: toDate
//   };

//   const response = await axios.post(
//     HISTORICAL_URL,
//     payload,
//     {
//       headers: createHeaders(jwtToken),
//       timeout: 20000
//     }
//   );

//   if (!response.data.status) {
//     throw new Error(
//       response.data.message || "Historical API failed"
//     );
//   }

//   return (response.data.data || []).map(candle => ({
//     timestamp: candle[0],
//     open: Number(candle[1]),
//     high: Number(candle[2]),
//     low: Number(candle[3]),
//     close: Number(candle[4]),
//     volume: Number(candle[5])
//   }));
// }

async function getHistoricalData(stock, jwtToken, fromDate, toDate, interval = "ONE_DAY") {

  const maxRetries = 10;
  let attempts = 0;

  while (true) {

    try {

      const payload = {
        exchange: "NSE",
        symboltoken: String(stock.Token),
        interval: interval,
        fromdate: fromDate,
        todate: toDate
      };

      const response = await axios.post(
        HISTORICAL_URL,
        payload,
        {
          headers: createHeaders(jwtToken),
          timeout: 20000
        }
      );

      if (!response.data.status) {
        throw new Error(
          response.data.message ||
          JSON.stringify(response.data) ||
          "Historical API failed"
        );
      }

      return (response.data.data || []).map(candle => ({
        timestamp: candle[0],
        open: Number(candle[1]),
        high: Number(candle[2]),
        low: Number(candle[3]),
        close: Number(candle[4]),
        volume: Number(candle[5])
      }));

    } catch (error) {

      // Check the complete error response
      const errorDetails = [
        error.message || "",
        JSON.stringify(error.response?.data || {}),
        error.response?.statusText || ""
      ].join(" ").toLowerCase();

      const statusCode = error.response?.status;

      // Detect rate limits and temporary server errors
      const isRetryable =
        statusCode === 429 ||
        (statusCode >= 500 && statusCode <= 599) ||
        error.code === "ECONNABORTED" ||
        error.code === "ETIMEDOUT" ||
        error.code === "ECONNRESET" ||
        errorDetails.includes("exceeding access rate") ||
        errorDetails.includes("too many requests") ||
        errorDetails.includes("rate limit") ||
        errorDetails.includes("access denied");

      if (!isRetryable) {
        throw error;
      }

      attempts++;

      if (attempts > maxRetries) {

        console.error(
          `${stock.Symbol}: Failed after ${maxRetries} retries.`
        );

        throw error;
      }

      console.log(
        `⚠️ ${stock.Symbol}: Rate limit detected.`
      );

      console.log(
        `Waiting 10 seconds. Retry ${attempts}/${maxRetries}`
      );

      await sleep(10000);

      console.log(
        `🔄 Retrying ${stock.Symbol}...`
      );
    }
  }
}


async function getMarketQuotes(stocks, jwtToken) {
  const tokens = stocks.map(stock => String(stock.Token));
  
    const payload = {
      mode: "FULL",
      exchangeTokens: {
        NSE: tokens
      }
    };
  
    const response = await axios.post(
      QUOTE_URL,
      payload,
      {
        headers: createHeaders(jwtToken),
        timeout: 20000
      }
    );
  
    if (!response.data.status) {
      throw new Error(
        response.data.message || "Quote API failed"
      );
    }
  
    return response.data.data?.fetched || [];
}

module.exports = {
  getHistoricalData,
  getMarketQuotes,
  sleep
};

// async function getStockQuote(symbolToken) {

  // const jwtToken = await getValidToken();

  // const response = await axios.post(
  //   'https://apiconnect.angelone.in/rest/secure/angelbroking/market/v1/quote/',
  //   {
  //     mode: 'FULL',
  //     exchangeTokens: {
  //       NSE: [symbolToken]
  //     }
  //   },
  //   {
  //     headers: {
  //       'X-PrivateKey': apiKey,
  //       'Accept': 'application/json',
  //       'X-SourceID': 'WEB',
  //       'X-ClientLocalIP': localIP,
  //       'X-ClientPublicIP': publicIP,
  //       'X-MACAddress': macAddress,
  //       'X-UserType': 'USER',
  //       'Authorization': `Bearer ${jwtToken}`,
  //       'Content-Type': 'application/json'
  //     }
  //   }
  // );
  // const stockQuote = JSON.stringify(response.data);
  // console.log(JSON.stringify(response.data));
  // return stockQuote;
// }

// module.exports = getStockQuote;

// getStockQuote().catch((error) => {
//   console.error(error.response?.data || error.message);
// });