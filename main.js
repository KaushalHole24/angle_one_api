const getStockQuote = require('./getStockQuote');

async function main() {

    const sbi = await getStockQuote(3045);
    console.log('SBI:', sbi);

    // const hdfc = await getStockQuote('1333');
    // console.log('HDFC:', hdfc);

}

main();