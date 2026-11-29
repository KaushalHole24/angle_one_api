const { generate } = require('otplib');

const TOTP_SECRET = 'JVHH7AAJPMBA542M5DK5EYZYOA';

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