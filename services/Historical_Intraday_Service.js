const {
    fetchIntradayData,
    readCachedCandles,
    mergeCandles,
    validateCandles,
    saveIntradayData,
    formatAPIDate
} = require('../src/intradayDataService');


const HISTORICAL_SESSIONS = 20;

const LOOKBACK_CALENDAR_DAYS = 35;

const INTERVAL_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

function getTradingDate(timestamp) {

    return formatAPIDate(
        Date.parse(timestamp)
    ).slice(0, 10);
}

function getHistoricalDateRange(
    lookbackDays = LOOKBACK_CALENDAR_DAYS,
    now = Date.now()
) {

    const today = formatAPIDate(now)
        .slice(0, 10);

    const pastDate = formatAPIDate(
        now - lookbackDays * DAY_MS
    ).slice(0, 10);

    const sessionStart = Date.parse(
        `${today}T09:15:00+05:30`
    );

    const sessionEnd = Date.parse(
        `${today}T15:30:00+05:30`
    );

    const completedTime = Math.floor(
        now / INTERVAL_MS
    ) * INTERVAL_MS;

    const endTime = Math.min(
        completedTime,
        sessionEnd
    );

    const toDate = endTime <= sessionStart

        ? `${today} 09:15`

        : formatAPIDate(endTime);

    return {

        fromDate: `${pastDate} 09:15`,

        toDate: toDate,

        currentDate: today
    };
}

function groupCandlesByDate(candles) {

    const tradingSessions = new Map();

    for (const candle of candles) {

        const tradingDate = getTradingDate(
            candle.timestamp
        );

        if (!tradingSessions.has(tradingDate)) {

            tradingSessions.set(
                tradingDate,
                []
            );
        }

        tradingSessions
            .get(tradingDate)
            .push(candle);
    }

    for (const sessionCandles of
        tradingSessions.values()) {

        sessionCandles.sort(
            (a, b) =>
                Date.parse(a.timestamp) -
                Date.parse(b.timestamp)
        );
    }

    return tradingSessions;
}

function getPreviousTradingSessions(
    tradingSessions,
    currentDate,
    requiredSessions = HISTORICAL_SESSIONS
) {

    const MIN_SESSION_CANDLES = 70;

    const availableDates = Array.from(
        tradingSessions.keys()
    )

        // Exclude today's session
        .filter(date => date < currentDate)

        // Exclude short or special sessions
        .filter(date => {

            const candles =
                tradingSessions.get(date);

            const firstCandleTime =
                formatAPIDate(
                    Date.parse(candles[0].timestamp)
                ).slice(11);

            return (
                candles.length >= MIN_SESSION_CANDLES &&
                firstCandleTime === "09:15"
            );
        })

        // Latest sessions first
        .sort(
            (a, b) => b.localeCompare(a)
        )

        // Select required number of sessions
        .slice(0, requiredSessions);


    return availableDates.map(date => ({

        date: date,

        candles: tradingSessions.get(date)

    }));
}

function filterCompletedCandles(
    candles,
    now = Date.now()
) {

    return candles.filter(candle => {

        const candleStart = Date.parse(
            candle.timestamp
        );

        const candleEnd =
            candleStart + INTERVAL_MS;

        return candleEnd <= now;
    });
}

function generateHistoricalSummary(
    historicalSessions
) {

    return historicalSessions.map(session => {

        const candles = session.candles;

        const totalVolume = candles.reduce(
            (sum, candle) =>
                sum + candle.volume,
            0
        );

        return {

            Date: session.date,

            Candles: candles.length,

            FirstCandle: formatAPIDate(
                Date.parse(candles[0].timestamp)
            ).slice(11),

            LastCandle: formatAPIDate(
                Date.parse(
                    candles[candles.length - 1]
                        .timestamp
                )
            ).slice(11),

            TotalVolume: totalVolume
        };
    });
}

async function collectHistoricalIntradayData(
    stock,
    jwtToken,
    requiredSessions = HISTORICAL_SESSIONS
) {

    console.log(
        `\nCollecting historical intraday data: ${
            stock.Symbol
        }`
    );

    const now = Date.now();


    // Step 1: Generate date range

    const dateRange = getHistoricalDateRange(
        LOOKBACK_CALENDAR_DAYS,
        now
    );

    console.log(
        `From Date: ${dateRange.fromDate}`
    );

    console.log(
        `To Date: ${dateRange.toDate}`
    );


    // Step 2: Read existing cache

    let candles = await readCachedCandles(
        stock
    );

    candles = filterCompletedCandles(
        candles,
        now
    );

    console.log(
        `Existing cached candles: ${
            candles.length
        }`
    );


    // Step 3: Check historical sessions

    let tradingSessions =
        groupCandlesByDate(candles);

    let historicalSessions =
        getPreviousTradingSessions(
            tradingSessions,
            dateRange.currentDate,
            requiredSessions
        );

    console.log(
        `Cached historical sessions: ${
            historicalSessions.length
        }`
    );


    // Step 4: Fetch bulk historical data

    if (
        historicalSessions.length <
        requiredSessions
    ) {

        console.log(
            "\nDownloading bulk historical data..."
        );

        const newCandles =
            await fetchIntradayData(
                stock,
                jwtToken,
                dateRange.fromDate,
                dateRange.toDate
            );

        console.log(
            `Downloaded candles: ${
                newCandles.length
            }`
        );

        candles = mergeCandles(
            candles,
            newCandles
        );

    } else {

        console.log(
            "Historical session count satisfied."
        );
    }


    // Step 5: Update current session only
    // if historical data was already available

    if (
        historicalSessions.length >=
        requiredSessions
    ) {

        const sessionStart = Date.parse(
            `${dateRange.currentDate}T09:15:00+05:30`
        );

        const requestEnd = Date.parse(
            dateRange.toDate.replace(' ', 'T') +
            ':00+05:30'
        );

        const cachedToday = candles.filter(
            candle =>
                getTradingDate(candle.timestamp) ===
                dateRange.currentDate
        );

        let requestStart = sessionStart;

        if (cachedToday.length > 0) {

            const lastTimestamp = Math.max(
                ...cachedToday.map(candle =>
                    Date.parse(candle.timestamp)
                )
            );

            requestStart =
                lastTimestamp + INTERVAL_MS;
        }

        if (
            requestStart + INTERVAL_MS <=
            requestEnd
        ) {

            console.log(
                "\nUpdating current session..."
            );

            const latestCandles =
                await fetchIntradayData(
                    stock,
                    jwtToken,
                    formatAPIDate(requestStart),
                    dateRange.toDate
                );

            candles = mergeCandles(
                candles,
                latestCandles
            );
        }
    }


    // Step 6: Validate all candles

    candles = validateCandles(candles);

    candles = filterCompletedCandles(
        candles,
        now
    );

    if (!candles.length) {

        throw new Error(
            `No historical candles for ${
                stock.Symbol
            }`
        );
    }


    // Step 7: Group updated candles

    tradingSessions =
        groupCandlesByDate(candles);


    // Step 8: Select historical sessions

    historicalSessions =
        getPreviousTradingSessions(
            tradingSessions,
            dateRange.currentDate,
            requiredSessions
        );


    // Step 9: Extract current session

    const todayCandles =
        tradingSessions.get(
            dateRange.currentDate
        ) || [];


    // Step 10: Save updated cache

    const filePath = saveIntradayData(
        stock,
        candles
    );


    // Step 11: Generate historical report

    const historicalSummary =
        generateHistoricalSummary(
            historicalSessions
        );

    console.log(
        "\nHISTORICAL SESSION SUMMARY"
    );

    console.table(historicalSummary);

    console.log(
        "\nHISTORICAL COLLECTION REPORT"
    );

    console.log(
        "--------------------------------"
    );

    console.log(
        `Stock: ${stock.Symbol}`
    );

    console.log(
        `Required historical sessions: ${
            requiredSessions
        }`
    );

    console.log(
        `Available historical sessions: ${
            historicalSessions.length
        }`
    );

    console.log(
        `Historical candles: ${
            historicalSessions.reduce(
                (sum, session) =>
                    sum + session.candles.length,
                0
            )
        }`
    );

    console.log(
        `Today's candles: ${
            todayCandles.length
        }`
    );

    console.log(
        `Total cached candles: ${
            candles.length
        }`
    );

    console.log(
        `Cache file: ${filePath}`
    );

    if (
        historicalSessions.length <
        requiredSessions
    ) {

        console.warn(
            "WARNING: Insufficient historical sessions."
        );
    }


    // Step 12: Return structured data

    return {

        stock: stock,

        historicalSessions:
            historicalSessions,

        todayCandles: todayCandles,

        allCandles: candles,

        historicalSummary:
            historicalSummary,

        sufficientHistory:
            historicalSessions.length >=
            requiredSessions
    };
}

module.exports = {

    getTradingDate,

    getHistoricalDateRange,

    groupCandlesByDate,

    getPreviousTradingSessions,

    filterCompletedCandles,

    generateHistoricalSummary,

    collectHistoricalIntradayData

};