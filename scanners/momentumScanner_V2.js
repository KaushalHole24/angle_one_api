// const {
//     collectIntradayData
// } = require('../src/intradayDataService');


// async function runMomentumScannerV2(jwtToken) {

//     console.log(
//         "\nStarting Momentum Scanner V2..."
//     );

//     const stock = {
//         Symbol: "HDFCBANK",
//         Token: "1333"
//     };

//     const fromDate = "2026-12-01 09:15";
//     const toDate = "2026-12-01 15:30";

//     const candles = await collectIntradayData(
//         stock,
//         jwtToken,
//         fromDate,
//         toDate
//     );

//     console.log("\nINTRADAY DATA SUMMARY");
//     console.log("-----------------------------");

//     console.log(`Stock: ${stock.Symbol}`);
//     console.log(`Token: ${stock.Token}`);
//     console.log(`Total candles: ${candles.length}`);

//     console.log("\nFirst 5 candles:");

//     console.table(
//         candles.slice(0, 5)
//     );

//     console.log("\nLast 5 candles:");

//     console.table(
//         candles.slice(-5)
//     );

//     return candles;
// }


// module.exports = {
//     runMomentumScannerV2
// };



// const {
//     collectHistoricalIntradayData
// } = require('../services/Historical_Intraday_Service');

const {
    collectHistoricalIntradayData,
    groupCandlesByDate,
    getPreviousTradingSessions
} = require('../services/Historical_Intraday_Service');

const {
    readCachedCandles
} = require('../src/intradayDataService');

const {
    getCandleTime
} = require('../indicators/rvol');

const {
    calculateRVOL 
} = require('../indicators/rvol');

const {
    calculateVWAP
} = require('../indicators/vwap');

const {
    calculateFiveMinuteMomentum
} = require('../indicators/momentum');

async function collectTestData(
    stock,
    testDate,
    cutoffTime
) {

    console.log("\nTEST MODE ACTIVATED");

    console.log(`Test date: ${testDate}`);

    console.log(`Cutoff candle: ${cutoffTime}`);

    console.log("Reading existing CSV cache...");


    // Step 1: Read cached candles

    const allCandles =
        await readCachedCandles(stock);


    if (!allCandles.length) {

        throw new Error(
            `No cached candles for ${stock.Symbol}`
        );
    }


    // Step 2: Group candles by trading date

    const tradingSessions =
        groupCandlesByDate(allCandles);


    // Step 3: Select requested trading session

    const sessionCandles =
        tradingSessions.get(testDate) || [];


    if (!sessionCandles.length) {

        throw new Error(
            `No cached candles for ${testDate}`
        );
    }


    // Step 4: Exclude future candles

    const todayCandles =
        sessionCandles.filter(candle =>

            getCandleTime(candle.timestamp)
                <= cutoffTime

        );


    if (!todayCandles.some(candle =>
        getCandleTime(candle.timestamp)
            === cutoffTime
    )) {

        throw new Error(
            `Cutoff candle ${cutoffTime} not available`
        );
    }


    // Step 5: Select previous 20 trading sessions

    const historicalSessions =
        getPreviousTradingSessions(

            tradingSessions,

            testDate,

            20

        );


    // Step 6: Check historical data availability

    const sufficientHistory =
        historicalSessions.length >= 20;


    // Step 7: Generate summary

    console.log(
        `Total cached candles: ${allCandles.length}`
    );

    console.log(
        `Historical sessions: ${historicalSessions.length}`
    );

    console.log(
        `Test session candles: ${todayCandles.length}`
    );

    console.log(
        `Sufficient history: ${sufficientHistory}`
    );

    console.log(
        "API calls for candle data: 0"
    );


    // Step 8: Return compatible result

    return {

        stock,

        historicalSessions,

        todayCandles,

        allCandles,

        sufficientHistory

    };
}

// async function runMomentumScannerV2(jwtToken) {

async function runMomentumScannerV2(

    jwtToken,

    mode = "LIVE",

    testDate = null,

    testCutoffTime = null

) {

    console.log(
        "\nStarting Momentum Scanner V2..."
    );

    const stock = {
        Symbol: "HDFCBANK",
        Token: "1333"
    };

    // const result =
    //     await collectHistoricalIntradayData(
    //         stock,
    //         jwtToken,
    //         20
    //     );

    let result;


if (mode === "TEST") {

    result = await collectTestData(

        stock,

        testDate,

        testCutoffTime

    );

} else if (mode === "LIVE") {

    result = await collectHistoricalIntradayData(

        stock,

        jwtToken,

        20

    );

} else {

    throw new Error(
        `Invalid scanner mode: ${mode}`
    );
}

    // const rvolResult = calculateRVOL(

    //         result.todayCandles,
        
    //         result.historicalSessions,
        
    //         1.5,
        
    //         "10:25"
    //     );

    // const TEST_CUTOFF_TIME = null;

    const TEST_CUTOFF_TIME =

    mode === "TEST"

        ? testCutoffTime

        : null;


const rvolResult = calculateRVOL(

    result.todayCandles,

    result.historicalSessions,

    1.5,

    TEST_CUTOFF_TIME

);

const vwapResult = calculateVWAP(

    result.todayCandles,

    null,

    TEST_CUTOFF_TIME

);

const fiveMinuteMomentumResult =
    calculateFiveMinuteMomentum(

        result.todayCandles,

        null,

        TEST_CUTOFF_TIME,

        0

    );

    console.log(
        "\nMOMENTUM V2 DATA SUMMARY"
    );

    console.log(
        "--------------------------------"
    );

    console.log(
        `Stock: ${result.stock.Symbol}`
    );

    console.log(
        `Historical sessions: ${
            result.historicalSessions.length
        }`
    );

    console.log(
        `Today's candles: ${
            result.todayCandles.length
        }`
    );

    console.log(
        `Total cached candles: ${
            result.allCandles.length
        }`
    );

    console.log(
        `Sufficient historical data: ${
            result.sufficientHistory
        }`
    );

    console.log(
        "\nFirst 5 historical candles:"
    );

    console.table(
        result.allCandles.slice(0, 5)
    );

    console.log(
        "\nLast 5 current session candles:"
    );

    console.table(
        result.todayCandles.slice(-5)
    );

    console.log(
        "\nRVOL ANALYSIS REPORT"
    );
    
    console.log(
        "--------------------------------"
    );
    
    console.log(
        `Stock: ${stock.Symbol}`
    );
    
    console.log(
        `Comparison cutoff: ${
            rvolResult.cutoffTime ?? "N/A"
        }`
    );
    
    console.log(
        `Today's cumulative volume: ${
            rvolResult.todayVolume?.toLocaleString('en-IN')
            ?? "N/A"
        }`
    );
    
    console.log(
        `Historical average volume: ${
            rvolResult.averageVolume?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `Valid historical sessions: ${
            rvolResult.validSessionCount ?? "N/A"
        }`
    );
    
    console.log(
        `Rejected historical sessions: ${
            rvolResult.rejectedSessionCount ?? "N/A"
        }`
    );
    
    console.log(
        `RVOL: ${
            rvolResult.rvol?.toFixed(2) ?? "N/A"
        }`
    );
    
    console.log(
        `Required RVOL: 1.5`
    );
    
    console.log(
        `Valid calculation: ${rvolResult.valid}`
    );
    
    console.log(
        `RVOL qualified: ${rvolResult.qualified}`
    );
    
    console.log(
        `Reason: ${rvolResult.reason}`
    );
    
    
    if (rvolResult.validSessions?.length) {
    
        console.log(
            "\nHISTORICAL VOLUME COMPARISON"
        );
    
        console.table(
            rvolResult.validSessions
        );
    }
    
    
    if (rvolResult.rejectedSessions?.length) {
    
        console.log(
            "\nREJECTED HISTORICAL SESSIONS"
        );
    
        console.table(
            rvolResult.rejectedSessions
        );
    }

    console.log(
        "\nVWAP ANALYSIS REPORT"
    );
    
    console.log(
        "--------------------------------"
    );
    
    console.log(
        `Stock: ${stock.Symbol}`
    );
    
    console.log(
        `Comparison cutoff: ${
            vwapResult.cutoffTime ?? "N/A"
        }`
    );
    
    console.log(
        `Candles used: ${
            vwapResult.candleCount ?? "N/A"
        }`
    );
    
    console.log(
        `Current price: ${
            vwapResult.currentPrice?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `VWAP: ${
            vwapResult.vwap?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `VWAP distance: ${
            vwapResult.vwapDistance?.toFixed(2)
            ?? "N/A"
        }%`
    );
    
    console.log(
        `VWAP direction: ${
            vwapResult.direction ?? "N/A"
        }`
    );
    
    console.log(
        `Cumulative volume: ${
            vwapResult.cumulativeVolume
                ?.toLocaleString('en-IN')
            ?? "N/A"
        }`
    );
    
    console.log(
        `Valid calculation: ${
            vwapResult.valid
        }`
    );
    
    console.log(
        `Expected direction: ${
            vwapResult.expectedDirection
            ?? "Not provided"
        }`
    );
    
    console.log(
        `VWAP qualified: ${
            vwapResult.qualified
            ?? "Not evaluated"
        }`
    );
    
    console.log(
        `Reason: ${vwapResult.reason}`
    );

    if (vwapResult.vwapSeries?.length) {

        console.log(
            "\nVWAP CANDLE SERIES"
        );
    
        console.table(
    
            vwapResult.vwapSeries.map(candle => ({
    
                Time: candle.timestamp.slice(11, 16),
    
                Close: candle.close.toFixed(2),
    
                Volume: candle.volume,
    
                TypicalPrice:
                    candle.typicalPrice.toFixed(2),
    
                CumulativeVolume:
                    candle.cumulativeVolume,
    
                VWAP:
                    candle.vwap?.toFixed(2)
                    ?? "N/A"
    
            }))
    
        );
    }

    console.log(
        "\n5-MINUTE MOMENTUM ANALYSIS REPORT"
    );
    
    console.log(
        "--------------------------------"
    );
    
    console.log(
        `Stock: ${stock.Symbol}`
    );
    
    console.log(
        `Lookback period: ${
            fiveMinuteMomentumResult.lookbackMinutes
            ?? "N/A"
        } minutes`
    );
    
    console.log(
        `Comparison cutoff: ${
            fiveMinuteMomentumResult.cutoffTime
            ?? "N/A"
        }`
    );
    
    console.log(
        `Previous candle: ${
            fiveMinuteMomentumResult.previousCandleTime
            ?? "N/A"
        }`
    );
    
    console.log(
        `Current candle: ${
            fiveMinuteMomentumResult.currentCandleTime
            ?? "N/A"
        }`
    );
    
    console.log(
        `Previous price: ${
            fiveMinuteMomentumResult.previousPrice
                ?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `Current price: ${
            fiveMinuteMomentumResult.currentPrice
                ?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `Price change: ${
            fiveMinuteMomentumResult.priceChange
                ?.toFixed(2)
            ?? "N/A"
        }`
    );
    
    console.log(
        `5-minute momentum: ${
            fiveMinuteMomentumResult.momentumPercentage
                ?.toFixed(4)
            ?? "N/A"
        }%`
    );
    
    console.log(
        `Momentum direction: ${
            fiveMinuteMomentumResult.direction
            ?? "N/A"
        }`
    );
    
    console.log(
        `Minimum threshold: ${
            fiveMinuteMomentumResult.minimumThreshold
            ?? "N/A"
        }%`
    );
    
    console.log(
        `Strength qualified: ${
            fiveMinuteMomentumResult.strengthQualified
            ?? "Not evaluated"
        }`
    );
    
    console.log(
        `Valid calculation: ${
            fiveMinuteMomentumResult.valid
        }`
    );
    
    console.log(
        `Expected direction: ${
            fiveMinuteMomentumResult.expectedDirection
            ?? "Not provided"
        }`
    );
    
    console.log(
        `Momentum qualified: ${
            fiveMinuteMomentumResult.qualified
            ?? "Not evaluated"
        }`
    );
    
    console.log(
        `Reason: ${
            fiveMinuteMomentumResult.reason
        }`
    );

    if (

        vwapResult.valid &&
    
        fiveMinuteMomentumResult.valid
    
    ) {
    
        console.log(
            "\nMOMENTUM CONSISTENCY CHECK"
        );
    
        console.log(
    
            "VWAP and momentum closing prices match:",
    
            vwapResult.currentPrice ===
            fiveMinuteMomentumResult.currentPrice
    
        );
    }

    return {

        result,
    
        rvolResult,
    
        vwapResult,

        fiveMinuteMomentumResult
    
    };
}


module.exports = {
    runMomentumScannerV2
};
