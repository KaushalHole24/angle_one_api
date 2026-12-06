// const getStockQuote = require('./src/getStockQuote');

// async function main() {

//     const sbi = await getStockQuote(3045);
//     console.log('SBI:', sbi);

//     const hdfc = await getStockQuote(1333);
//     console.log('HDFC:', hdfc);
// }

// main();


const path = require("path");

// Load .env from config folder
require("dotenv").config({
  path: path.join(__dirname, "config", ".env")
});

const { runMomentumScanner } = require(
  './scanners/momentumScanner_V1'
);

const { runScanner } = require("./scanners/stockScanner");
const { getValidToken } = require('./src/authentication');

async function main() {

  try {

    console.log("Starting Angel One Stock Scanner...");

    // const jwtToken = process.env.JWT_TOKEN;
    const jwtToken = await getValidToken();

    await runMomentumScanner(jwtToken);

    if (!jwtToken) {
      throw new Error("JWT_TOKEN is missing from config/.env");
    }

    await runScanner(jwtToken);

    console.log("\nAll operations completed successfully.");

  } catch (error) {

    console.error("\nScanner failed:", error.message);

  }
}

main();
