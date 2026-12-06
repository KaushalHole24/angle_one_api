
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, "config", ".env")
});

const {
    getValidToken
} = require('./src/authentication');

const {
    runMomentumScannerV2
} = require('./scanners/momentumScanner_V2');

const MODE = "TEST";

const TEST_DATE = "2026-12-02";

const TEST_CUTOFF_TIME = "10:25";

async function momentum_v2() {

    try {

        console.log(
            "Starting Angel One Stock Scanner..."
        );

        // Step 1: Get valid JWT token

        // const jwtToken = await getValidToken();


        // Step 2: Execute Momentum Scanner V2

        // await runMomentumScannerV2(jwtToken);

        let jwtToken = null;


if (MODE === "LIVE") {

    jwtToken = await getValidToken();

} else if (MODE === "TEST") {

    console.log(
        "Running in TEST mode. Authentication skipped."
    );

} else {

    throw new Error(
        `Invalid execution mode: ${MODE}`
    );
}


await runMomentumScannerV2(

    jwtToken,

    MODE,

    TEST_DATE,

    TEST_CUTOFF_TIME

);

        // Step 3: Completion message

        console.log(
            "\nAll operations completed successfully."
        );

    } catch (error) {

        console.error(
            "\nERROR:",
            error.message
        );

        console.error(error.stack);

        process.exitCode = 1;
    }
}


momentum_v2();
