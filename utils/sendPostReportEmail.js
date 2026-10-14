const { encode } = require('html-entities');
const { createEmailTransporter, env } = require('./emailTransport');

const sendPostReportEmail = async ({ post_id, reason, additionalInfo, date, post }) => {
  try {
    const transporter = createEmailTransporter();
    await transporter.verify();

    const escapedInfo = additionalInfo.trim() === "" ? null : encode(additionalInfo);

    let additionalInfoHtml = '';
    if (escapedInfo) {
      additionalInfoHtml = `
          <p style="margin: 15px 0;">
            <strong style="color: #2c3e50;">Additional Info:</strong> 
            <span style="color: #7f8c8d;">${escapedInfo}</span>
          </p>
        `;
    }

    let mailOptions = {
      from: `Plant Wellness <${env('send_email_to_user')}>`,
      to: env('send_email_to_user'),
      replyTo: post.email,
      subject: `Report on ${post.username}'s Community Post`,
      html: `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #333; padding: 0; margin: 0; background-color: #f4f4f4; width: 100%; max-width: 650px; margin: 20px auto; background: #ffffff; border: 1px solid #ececec; border-radius: 10px; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15); padding: 25px; background: linear-gradient(135deg, #f0f4f7, #ffffff);">
            <div style="text-align: center; margin-bottom: 20px;">
              <h1 style="display: inline; color: #158745; font-size: 32px; margin: 0; padding: 0 10px; font-weight: bold;">Plant Wellness</h1>
            </div>
            <h2 style="color: #2c3e50; border-bottom: 3px solid #82c19d; padding-bottom: 15px; margin-bottom: 25px; font-size: 24px;">Post-Id "<b>${post_id}</b>"</h2>
            <div style="font-size: 17px; line-height: 1.8; color: #555;">
              <p style="margin: 15px 0;">
                <strong style="color: #2c3e50;">Reason:</strong> 
                <span style="color: #7f8c8d;">${reason}</span>
              </p>
              ${additionalInfoHtml} 
              <p style="margin: 15px 0;">
                <strong style="color: #2c3e50;">Date of Report:</strong> 
                <span style="color: #7f8c8d;">${date}</span>
              </p>  
            </div>
          </div>
        `
    };

    await transporter.sendMail(mailOptions);

  } catch (error) {
    console.error('Error sending report email:', error);
    throw new Error('Error sending report email');
  }
};


module.exports = sendPostReportEmail;