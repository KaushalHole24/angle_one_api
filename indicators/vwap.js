const {
    getCandleTime,
    getLatestCandleTime,
    validateComparisonWindow
} = require('./rvol');


const MARKET_START = "09:15";

const MARKET_END = "15:25";

function calculateTypicalPrice(candle) {

    const high = candle.high;

    const low = candle.low;

    const close = candle.close;

    return (high + low + close) / 3;
}

function getSessionCandles(
    candles,
    cutoffTime
) {

    return candles.filter(candle => {

        const candleTime =
            getCandleTime(
                candle.timestamp
            );

        return (

            candleTime >= MARKET_START &&

            candleTime <= MARKET_END &&

            candleTime <= cutoffTime

        );

    }).sort(

        (a, b) =>

            Date.parse(a.timestamp) -
            Date.parse(b.timestamp)

    );
}

function calculateVWAPSeries(candles) {

    let cumulativePriceVolume = 0;

    let cumulativeVolume = 0;

    const vwapSeries = [];


    for (const candle of candles) {

        const typicalPrice =
            calculateTypicalPrice(candle);


        const priceVolume =
            typicalPrice * candle.volume;


        cumulativePriceVolume +=
            priceVolume;


        cumulativeVolume +=
            candle.volume;


        const vwap =
            cumulativeVolume > 0

                ? cumulativePriceVolume /
                  cumulativeVolume

                : null;


        vwapSeries.push({

            timestamp: candle.timestamp,

            open: candle.open,

            high: candle.high,

            low: candle.low,

            close: candle.close,

            volume: candle.volume,

            typicalPrice,

            priceVolume,

            cumulativeVolume,

            cumulativePriceVolume,

            vwap

        });
    }

    return vwapSeries;
}

function getVWAPDirection(
    currentPrice,
    vwap
) {

    if (currentPrice > vwap) {

        return "BULLISH";
    }

    if (currentPrice < vwap) {

        return "BEARISH";
    }

    return "NEUTRAL";
}

function calculateVWAPDistance(
    currentPrice,
    vwap
) {

    if (

        !Number.isFinite(vwap) ||

        vwap <= 0

    ) {

        return null;
    }

    return (

        (currentPrice - vwap) /

        vwap

    ) * 100;
}

function calculateVWAP(

    todayCandles,

    expectedDirection = null,

    requestedCutoffTime = null

) {

    // Step 1: Validate today's data

    if (!todayCandles.length) {

        return {

            valid: false,

            qualified: false,

            vwap: null,

            reason: "No current session candles"

        };
    }


    // Step 2: Determine latest candle time

    const latestCandleTime =
        getLatestCandleTime(
            todayCandles
        );


    const cutoffTime =
        requestedCutoffTime ||
        latestCandleTime;


    if (cutoffTime > latestCandleTime) {

        return {

            valid: false,

            qualified: false,

            vwap: null,

            reason:
                "Requested candle is not available"

        };
    }


    // Step 3: Select required candles

    const sessionCandles =
        getSessionCandles(

            todayCandles,

            cutoffTime

        );


    // Step 4: Validate comparison window

    const validWindow =
        validateComparisonWindow(

            sessionCandles,

            cutoffTime

        );


    if (!validWindow) {

        return {

            valid: false,

            qualified: false,

            vwap: null,

            cutoffTime,

            reason:
                "Incomplete current session data"

        };
    }


    // Step 5: Validate OHLCV values

    const validCandles =
        sessionCandles.every(candle =>

            Number.isFinite(candle.high) &&

            Number.isFinite(candle.low) &&

            Number.isFinite(candle.close) &&

            Number.isFinite(candle.volume) &&

            candle.low > 0 &&

            candle.high >= candle.close &&

            candle.close >= candle.low &&

            candle.volume >= 0

        );


    if (!validCandles) {

        return {

            valid: false,

            qualified: false,

            vwap: null,

            reason: "Invalid candle values"

        };
    }


    // Step 6: Calculate VWAP series

    const vwapSeries =
        calculateVWAPSeries(
            sessionCandles
        );


    const latestCandle =
        vwapSeries[
            vwapSeries.length - 1
        ];


    if (

        !latestCandle ||

        !Number.isFinite(latestCandle.vwap) ||

        latestCandle.vwap <= 0

    ) {

        return {

            valid: false,

            qualified: false,

            vwap: null,

            reason: "Invalid VWAP value"

        };
    }


    // Step 7: Extract latest price and VWAP

    const currentPrice =
        latestCandle.close;

    const vwap =
        latestCandle.vwap;


    // Step 8: Determine VWAP direction

    const direction =
        getVWAPDirection(

            currentPrice,

            vwap

        );


    // Step 9: Calculate distance from VWAP

    const vwapDistance =
        calculateVWAPDistance(

            currentPrice,

            vwap

        );


    // Step 10: Check direction qualification

    const qualified =
        expectedDirection === null

            ? null

            : direction !== "NEUTRAL" &&
              direction === expectedDirection;


    // Step 11: Generate reason

    let reason;

    if (expectedDirection === null) {

        reason =
            "VWAP calculated successfully";

    } else if (qualified) {

        reason =
            "VWAP confirms expected direction";

    } else {

        reason =
            "VWAP does not confirm expected direction";
    }


    // Step 12: Return final result

    return {

        valid: true,

        qualified,

        currentPrice,

        vwap,

        vwapDistance,

        direction,

        expectedDirection,

        cutoffTime,

        candleCount:
            sessionCandles.length,

        cumulativeVolume:
            latestCandle.cumulativeVolume,

        cumulativePriceVolume:
            latestCandle.cumulativePriceVolume,

        vwapSeries,

        reason

    };
}

module.exports = {

    calculateTypicalPrice,

    getSessionCandles,

    calculateVWAPSeries,

    getVWAPDirection,

    calculateVWAPDistance,

    calculateVWAP

};