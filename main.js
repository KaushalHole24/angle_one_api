require('dotenv').config();

const apiKey = process.env.API_KEY;
const clientId = process.env.CLIENT_ID;
const totpSecret = process.env.TOTP_SECRET;

const axios = require('axios');
const login = require('./Login/login');

async function main() {
  const jwtToken = await login();

  const response = await axios.post(
    'https://apiconnect.angelone.in/rest/secure/angelbroking/market/v1/quote/',
    {
      mode: 'FULL',
      exchangeTokens: {
        NSE: ['1333']
      }
    },
    {
      headers: {
        'X-PrivateKey': apiKey,
        'Accept': 'application/json',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '192.168.1.35',
        'X-ClientPublicIP': '103.184.127.98',
        'X-MACAddress': 'a1:b2:c3:d4:e5:f6',
        'X-UserType': 'USER',
        'Authorization': `Bearer ${jwtToken}`,
        'Content-Type': 'application/json'
      }
    }
  );

  console.log(JSON.stringify(response.data));
}

main().catch((error) => {
  console.error(error.response?.data || error.message);
});