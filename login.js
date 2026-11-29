
const axios = require('axios');

async function login() {
    const response = await axios.post(
        'https://apiconnect.angelone.in/rest/auth/angelbroking/user/v1/loginByPassword',
        {
            clientcode: 'IIRA163259',
            password: '1234',
            totp: '281809'
        },
        {
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-UserType': 'USER',
                'X-SourceID': 'WEB',
                'X-ClientLocalIP': '192.168.1.35',
                'X-ClientPublicIP': '103.184.127.98',
                'X-MACAddress': 'a1:b2:c3:d4:e5:f6',
                'X-PrivateKey': 'JLtRmt7v'
            }
        }
    );

    const jwtToken = response.data?.data?.jwtToken;
    if (!response.data?.status || !jwtToken) {
        throw new Error(response.data?.message || 'Login failed: JWT token was not returned.');
    }

    console.log('Login successful; JWT token received.');
    return jwtToken;
}

module.exports = login;
