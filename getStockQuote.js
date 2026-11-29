require('dotenv').config();

const apiKey = process.env.API_KEY;

const localIP = process.env.LOCAL_IP;
const publicIP = process.env.PUBLIC_IP;
const macAddress = process.env.MAC_ADDRESS;

const axios = require('axios');
// const { authenticate } = require('./Login/authentication');
const { getValidToken } = require('./Login/authentication');

async function getStockQuote(symbolToken) {
  // const jwtToken = await authenticate();

  const jwtToken = await getValidToken();

  const response = await axios.post(
    'https://apiconnect.angelone.in/rest/secure/angelbroking/market/v1/quote/',
    {
      mode: 'FULL',
      exchangeTokens: {
        NSE: [symbolToken]
      }
    },
    {
      headers: {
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
  );

  console.log(JSON.stringify(response.data));
}

module.exports = getStockQuote;

// getStockQuote().catch((error) => {
//   console.error(error.response?.data || error.message);
// });