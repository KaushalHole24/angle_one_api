const path = require('path');

require('dotenv').config({
    path: path.join(__dirname, '..', 'config', '.env')
});

const toptSecret = process.env.TOTP_SECRET;

const { generate } = require('otplib');
const TOTP_SECRET = toptSecret;

async function otp() {

    try{
        const totp = await generate({secret: TOTP_SECRET});
        // console.log('Generated TOTP:', totp);
        return totp;
    }catch (error) {
        console.log(error.response?.data || error.message);
    }

}

module.exports = otp;