
const axios = require("axios");
const fs = require("fs");
const { parse } = require("csv-parse/sync");
const path = require('path');

        async function getNifty500Tokens() {
            try {
                console.log("Reading Nifty 500 CSV...");
        
                const csvPath = path.join(__dirname, "ind_nifty500list.csv");

                const csvData = fs.readFileSync(csvPath, "utf8");
        
                console.log("Step 1 completed!");
        
                const stocks = parse(csvData, {
                    columns: true,
                    skip_empty_lines: true,
                    trim: true
                });
        
                console.log("Total Nifty 500 stocks:", stocks.length);
                console.log("Step 2: Downloading Angel One instrument master...");
        
                const masterResponse = await axios.get(
                    "https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json",
                    { timeout: 30000 }
                );
        
                console.log("Step 2 completed!");

        const instruments = masterResponse.data;

        // 3. Match NSE equity instruments
        const results = stocks.map(stock => {
            const tradingSymbol = `${stock.Symbol}-EQ`;

            const instrument = instruments.find(item =>
                item.symbol === tradingSymbol &&
                ["NSE", "nse_cm"].includes(item.exch_seg)
            );

            return {
                company: stock["Company Name"],
                tradingSymbol: tradingSymbol,
                exchange: "NSE",
                token: instrument ? instrument.token : "NOT FOUND"
            };
        });

        // 4. Save results to CSV
        const csv = [
            "Company,TradingSymbol,Exchange,Token",
            ...results.map(item =>
                `"${item.company}","${item.tradingSymbol}","${item.exchange}","${item.token}"`
            )
        ].join("\n");

        fs.writeFileSync("Nifty500Tokens.csv", csv);

        console.log("Total stocks:", results.length);
        console.log(
            "Tokens found:",
            results.filter(item => item.token !== "NOT FOUND").length
        );
        console.log("CSV file created successfully!");

    } catch (error) {
        console.error("Error:", error.message);
    }
}

getNifty500Tokens();
