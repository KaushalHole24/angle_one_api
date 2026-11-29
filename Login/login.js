const axios = require('axios');
const otp = require('./otp');

async function login() {

    try {
        const totp = await otp();

        const response = await axios.post(
            'https://apiconnect.angelone.in/rest/auth/angelbroking/user/v1/loginByPassword',
            {
                clientcode: 'IIRA163259',
                password: '1234',
                totp: totp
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

        if (response.data.status) {
            const jwtToken = response.data.data.jwtToken;

            // console.log('Login Successful!');
            // console.log('JWT Token received!');
            // console.log("JWT Token",jwtToken);

            return jwtToken;
        }

        console.log('Login failed:', response.data.message);

    } catch (error) {
        console.log(error.response?.data || error.message);
    }
}

module.exports = login;
