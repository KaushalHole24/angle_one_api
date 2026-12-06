const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

const {
    getHistoricalData,
    sleep
} = require('../src/getStockQuote');

const INTRADAY_DIR = path.join(
    __dirname,
    '..',
    'output',
    'intraday'
);

function getIntradayFilePath(stock) {

    return path.join(
        INTRADAY_DIR,
        `${stock.Token}_5min.csv`
    );
}

function readCachedCandles(stock) {

    const filePath = getIntradayFilePath(stock);

    if (!fs.existsSync(filePath)) {

        console.log("No existing cache found.");

        return Promise.resolve([]);
    }

    return new Promise((resolve, reject) => {

        const candles = [];

        const stream = fs.createReadStream(
            filePath
        );

        stream.on('error', reject);

        stream
            .pipe(csv())

            .on('data', row => {

                candles.push({

                    timestamp: row.Timestamp,
                    open: Number(row.Open),
                    high: Number(row.High),
                    low: Number(row.Low),
                    close: Number(row.Close),
                    volume: Number(row.Volume)

                });
            })

            .on('end', () => {

                resolve(
                    validateCandles(candles)
                );
            })

            .on('error', reject);
    });
}

// Function 1: Fetch intraday candles

async function fetchIntradayData(
    stock,
    jwtToken,
    fromDate,
    toDate
) {

    const candles = await getHistoricalData(
        stock,
        jwtToken,
        fromDate,
        toDate,
        "FIVE_MINUTE"
    );

    return candles;
}


// Function 2: Validate candles

function validateCandles(candles) {

    const candleMap = new Map();

    for (const candle of candles) {

        const timestamp = Date.parse(
            candle.timestamp
        );

        if (!Number.isFinite(timestamp)) {
            continue;
        }

        const prices = [
            candle.open,
            candle.high,
            candle.low,
            candle.close
        ];

        const validPrices = prices.every(
            price =>
                Number.isFinite(price) &&
                price > 0
        );

        const validVolume =
            Number.isFinite(candle.volume) &&
            candle.volume >= 0;

        if (!validPrices || !validVolume) {
            continue;
        }

        if (
            candle.high < Math.max(
                candle.open,
                candle.close,
                candle.low
            ) ||
            candle.low > Math.min(
                candle.open,
                candle.close
            )
        ) {
            continue;
        }

        candleMap.set(timestamp, candle);
    }

    return Array.from(candleMap.values())
        .sort(
            (a, b) =>
                Date.parse(a.timestamp) -
                Date.parse(b.timestamp)
        );
}


function mergeCandles(
    existingCandles,
    newCandles
) {

    const combinedCandles = [
        ...existingCandles,
        ...newCandles
    ];

    return validateCandles(
        combinedCandles
    );
}

// Check missing candles for a completed trading session

function checkMissingCandles(candles, tradingDate) {

    const INTERVAL_MS = 5 * 60 * 1000;

    const sessionStart = Date.parse(
        `${tradingDate}T09:15:00+05:30`
    );

    const sessionEnd = Date.parse(
        `${tradingDate}T15:30:00+05:30`
    );

    const availableTimestamps = new Set(
        candles.map(candle =>
            Date.parse(candle.timestamp)
        )
    );

    const missingCandles = [];

    let expectedCandles = 0;
    let availableCandles = 0;

    for (
        let time = sessionStart;
        time < sessionEnd;
        time += INTERVAL_MS
    ) {

        expectedCandles++;

        if (availableTimestamps.has(time)) {

            availableCandles++;

        } else {

            missingCandles.push(
                new Date(time).toLocaleString(
                    'en-IN',
                    {
                        timeZone: 'Asia/Kolkata',
                        hour12: false
                    }
                )
            );
        }
    }

    return {
        expectedCandles,
        availableCandles,
        missingCount: missingCandles.length,
        missingCandles,
        completenessPercent:
            (availableCandles / expectedCandles) * 100
    };
}


function getMissingTimestamps(
    candles,
    fromDate,
    toDate
) {

    const INTERVAL_MS = 5 * 60 * 1000;

    const start = Date.parse(
        fromDate.replace(' ', 'T') +
        ':00+05:30'
    );

    const end = Date.parse(
        toDate.replace(' ', 'T') +
        ':00+05:30'
    );

    if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start >= end
    ) {
        throw new Error("Invalid date range");
    }

    const availableTimestamps = new Set(
        candles.map(candle =>
            Date.parse(candle.timestamp)
        )
    );

    const missingTimestamps = [];

    for (
        let time = start;
        time + INTERVAL_MS <= end;
        time += INTERVAL_MS
    ) {

        if (!availableTimestamps.has(time)) {

            missingTimestamps.push(time);
        }
    }

    return missingTimestamps;
}

function groupMissingTimestamps(timestamps) {

    if (!timestamps.length) {
        return [];
    }

    const INTERVAL_MS = 5 * 60 * 1000;

    const sorted = [...new Set(timestamps)]
        .sort((a, b) => a - b);

    const ranges = [];

    let start = sorted[0];
    let previous = sorted[0];

    for (let i = 1; i < sorted.length; i++) {

        const current = sorted[i];

        if (current - previous !== INTERVAL_MS) {

            ranges.push({
                start: start,
                end: previous + INTERVAL_MS
            });

            start = current;
        }

        previous = current;
    }

    ranges.push({
        start: start,
        end: previous + INTERVAL_MS
    });

    return ranges;
}

function formatAPIDate(timestamp) {

    const formatter = new Intl.DateTimeFormat(
        'en-GB',
        {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }
    );

    const parts = Object.fromEntries(

        formatter
            .formatToParts(new Date(timestamp))
            .map(part => [
                part.type,
                part.value
            ])
    );

    return (
        `${parts.year}-${parts.month}-${parts.day} ` +
        `${parts.hour}:${parts.minute}`
    );
}

// Function 3: Save intraday data

function saveIntradayData(stock, candles) {

    fs.mkdirSync(
        INTRADAY_DIR,
        { recursive: true }
    );

    const filePath = getIntradayFilePath(stock);

    const headers = [
        "Symbol",
        "Token",
        "Timestamp",
        "Open",
        "High",
        "Low",
        "Close",
        "Volume"
    ];

    const rows = candles.map(candle => [

        stock.Symbol,
        stock.Token,
        candle.timestamp,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.volume

    ].join(','));

    const content = [
        headers.join(','),
        ...rows
    ].join('\n');

    fs.writeFileSync(
        filePath,
        content,
        'utf8'
    );

    return filePath;
}


// Function 4: Collect intraday data
async function collectIntradayData(
    stock,
    jwtToken,
    fromDate,
    toDate
) {

    console.log(
        `\nCollecting intraday data: ${stock.Symbol}`
    );

    // Step 1: Read existing cache

    let candles = await readCachedCandles(stock);

    console.log(
        `Cached candles: ${candles.length}`
    );


    // Step 2: Identify missing candles

    const missingTimestamps =
        getMissingTimestamps(
            candles,
            fromDate,
            toDate
        );

    console.log(
        `Missing candles: ${missingTimestamps.length}`
    );


    // Step 3: Group missing timestamps

    const missingRanges =
        groupMissingTimestamps(
            missingTimestamps
        );

    console.log(
        `Required API requests: ${missingRanges.length}`
    );


    // Step 4: Fetch missing data

    let successfulRequests = 0;
    let failedRequests = 0;
    let downloadedCandles = 0;

    for (const range of missingRanges) {

        const INTERVAL_MS = 5 * 60 * 1000;

const tradingDate = formatAPIDate(
    range.start
).slice(0, 10);

const sessionStart = Date.parse(
    `${tradingDate}T09:15:00+05:30`
);

const sessionEnd = Date.parse(
    `${tradingDate}T15:30:00+05:30`
);

const requestFrom = formatAPIDate(
    Math.max(
        range.start - INTERVAL_MS,
        sessionStart
    )
);

const requestTo = formatAPIDate(
    Math.min(
        range.end + INTERVAL_MS,
        sessionEnd
    )
);

        console.log(
            `Fetching: ${requestFrom} to ${requestTo}`
        );

        try {

            const newCandles =
                await fetchIntradayData(
                    stock,
                    jwtToken,
                    requestFrom,
                    requestTo
                );

                console.log("\nAPI RETURNED CANDLES:");

                console.table(newCandles);

            downloadedCandles +=
                newCandles.length;

            candles = mergeCandles(
                candles,
                newCandles
            );

            successfulRequests++;

        } catch (error) {

            failedRequests++;

            console.error(
                "Intraday request failed:",
                error.message
            );
        }

        await sleep(1100);
    }


    // Step 5: Validate merged candles

    candles = validateCandles(candles);

    if (!candles.length) {

        throw new Error(
            `No valid candles for ${stock.Symbol}`
        );
    }


    // Step 6: Generate quality report

    const tradingDate = fromDate.slice(0, 10);

    const qualityReport =
        checkMissingCandles(
            candles,
            tradingDate
        );

        const remainingMissingTimestamps =
        getMissingTimestamps(
            candles,
            fromDate,
            toDate
        );
    
    const recoveredCandles =
        missingTimestamps.length -
        remainingMissingTimestamps.length;

    // Step 7: Update local cache

    const filePath = getIntradayFilePath(stock);

    if (successfulRequests > 0) {

        saveIntradayData(
            stock,
            candles
        );

        console.log("Cache updated.");

    } else {

        console.log("Existing cache preserved.");
    }


    // Step 8: Print final report

    console.log("\nCACHE SUMMARY");
    console.log("-----------------------------");

    console.log(
        `Successful API requests: ${successfulRequests}`
    );

    console.log(
        `Failed API requests: ${failedRequests}`
    );

    console.log(
        `Downloaded candles: ${downloadedCandles}`
    );

    console.log(
        `Total cached candles: ${candles.length}`
    );

    console.log(
        `Expected session candles: ${qualityReport.expectedCandles}`
    );

    console.log(
        `Available session candles: ${qualityReport.availableCandles}`
    );

    console.log(
        `Remaining missing candles: ${qualityReport.missingCount}`
    );

    console.log(
        `Recovered missing candles: ${recoveredCandles}`
    );

    console.log(
        `Data completeness: ${
            qualityReport.completenessPercent.toFixed(2)
        }%`
    );

    if (qualityReport.missingCount > 0) {

        console.warn(
            "\nWARNING: Missing candle timestamps"
        );

        console.table(
            qualityReport.missingCandles
        );
    }

    console.log(`Cache file: ${filePath}`);


    // Step 9: Return only requested candles

    const start = Date.parse(
        fromDate.replace(' ', 'T') +
        ':00+05:30'
    );

    const end = Date.parse(
        toDate.replace(' ', 'T') +
        ':00+05:30'
    );

    return candles.filter(candle => {

        const time = Date.parse(
            candle.timestamp
        );

        return (
            time >= start &&
            time + 5 * 60 * 1000 <= end
        );
    });
}


module.exports = {

    getIntradayFilePath,
    readCachedCandles,
    fetchIntradayData,
    validateCandles,
    mergeCandles,
    checkMissingCandles,
    getMissingTimestamps,
    groupMissingTimestamps,
    formatAPIDate,
    saveIntradayData,
    collectIntradayData

};