const path = require('path');

require('dotenv').config({
    path: path.join(__dirname, '..', 'config', '.env')
});

const clientID = process.env.CLIENT_ID;
const clientPIN = process.env.CLIENT_PIN;
const apiKey = process.env.API_KEY;
const localIP = process.env.LOCAL_IP;
const publicIP = process.env.PUBLIC_IP;
const macAddress = process.env.MAC_ADDRESS;

const fs = require('fs');
const axios = require('axios');
const otp = require('./otp');

const TOKEN_FILE = path.join(__dirname, '..','config','token.json');

let jwtToken = null;
let jwtExpiry = 0;

function loadToken() {
    try {
        if (!fs.existsSync(TOKEN_FILE)) {
            return;
        }

        const storedData = JSON.parse(
            fs.readFileSync(TOKEN_FILE, 'utf8')
        );

        jwtToken = storedData.jwtToken;
        jwtExpiry = storedData.jwtExpiry;

        console.log('Existing JWT loaded from token.json');

    } catch (error) {
        console.log('Unable to load saved JWT:', error.message);
        jwtToken = null;
        jwtExpiry = 0;
    }
}

function saveToken(token, expiry) {
    const tokenData = {
        jwtToken: token,
        jwtExpiry: expiry
    };

    fs.writeFileSync(
        TOKEN_FILE,
        JSON.stringify(tokenData, null, 4),
        'utf8'
    );

    console.log('JWT saved to token.json');
}

function getTokenExpiry(token) {
    const payload = token.split('.')[1];

    const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
    );

    if (!decoded.exp) {
        throw new Error('JWT does not contain an exp claim');
    }

    return decoded.exp * 1000;
}

async function authenticate() {
    const totp = await otp();

    const response = await axios.post(
        'https://apiconnect.angelone.in/rest/auth/angelbroking/user/v1/loginByPassword',
        {
            clientcode: clientID,
            password: clientPIN,
            totp: totp
        },
        {
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-UserType': 'USER',
                'X-SourceID': 'WEB',
                'X-ClientLocalIP': localIP,
                'X-ClientPublicIP': publicIP,
                'X-MACAddress': macAddress,
                'X-PrivateKey': apiKey
            }
        }
    );

    if (!response.data.status) {
        console.log('Login failed:', response.data.message);
    }

    jwtToken = response.data.data.jwtToken;
    jwtExpiry = getTokenExpiry(jwtToken);

    // console.log('Login Successful!');
    // console.log("JWT Token",jwtToken);

    saveToken(jwtToken, jwtExpiry);

    console.log(
        'JWT expires at:',
        new Date(jwtExpiry).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata'
        })
    );

    return jwtToken;
}

async function getValidToken() {

    const safetyBuffer = 60 * 1000;

    if (jwtToken && Date.now() < jwtExpiry - safetyBuffer) {
        console.log('Using existing JWT token');
        return jwtToken;
    }

    console.log('JWT missing or expired. Logging in again...');

    return await authenticate();
}

loadToken();

module.exports = {
    authenticate,
    getValidToken
}