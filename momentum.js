const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, "config", ".env")
});

const { runMomentumScanner } = require(
  './scanners/momentumScanner_V1'
);

const { getValidToken } = require(
    './src/authentication'
);

async function momentum() {

  try {

    console.log("Starting Angel One Stock Scanner...");

    const jwtToken = await getValidToken();

    await runMomentumScanner(jwtToken);

    if (!jwtToken) {
      throw new Error("JWT_TOKEN is missing from config/.env");
    }

    console.log("\nAll operations completed successfully.");

  } catch (error) {

    console.error("\nScanner failed:", error.message);

  }
}

momentum();