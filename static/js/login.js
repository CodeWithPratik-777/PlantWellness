document.addEventListener('DOMContentLoaded', async function () {
  const cfg = window.config;
  if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }
  // Do not carry stale account UI from a previous session into a newly logged-in account.
  function clearStaleClientIdentity() {
    ['user', 'userData', 'user_data', 'profilePicture', 'profile_picture', 'isAdmin', 'role', 'token', 'authToken']
      .forEach(key => { try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch (_) {} });
  }

  const loginButton = document.querySelector('#Login');
  const forgotpasswordlinkDiv = document.getElementById('forgot-password-link-div');
  const loginwithphonenumButton = document.getElementById('LoginWithPhoneNum');
  const loginwithemailButton = document.getElementById('LoginWithEmail');
  const loginwithusernameForm = document.getElementById('login-with-username-form');
  const loginwithphoneForm = document.getElementById('login-with-phone-form');
  const phoneInput = document.getElementById('phone');
  const otpInput = document.getElementById("otp");
  const phoneError = document.getElementById('phone-error');
  const country_code = document.getElementById("country-code");
  const verify_phone_otp_div = document.getElementById("verify-phone-otp-div");
  const phone_verification_error = document.getElementById("phone-verification-error");
  const verifyphoneloginButton = document.getElementById('Verify-phone-login');
  const resendOtp = document.getElementById('resend-otp');

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.has('verified')) {
    showToast('Account Verified', "#4caf50");
    history.replaceState({}, document.title, "/login");
  }

  let otpcountdown = 15;

  function updateResendOtp() {
    if (otpcountdown > 0) {
      resendOtp.innerText = `Resend OTP (${otpcountdown}s)`;
      resendOtp.style.pointerEvents = "none";
      resendOtp.style.cursor = "not-allowed";
      otpcountdown--;
      setTimeout(updateResendOtp, 1000);
    } else {
      resendOtp.innerText = "Resend OTP";
      resendOtp.style.pointerEvents = "auto";
      resendOtp.style.cursor = "pointer";
      resendOtp.style.opacity = "1";
    }
  }

  loginwithphonenumButton.addEventListener('click', (event) => {
    event.preventDefault();
    loginwithphoneForm.style.display = "block";
    forgotpasswordlinkDiv.style.display = "none";
    loginwithusernameForm.style.display = "none";
  });
  
  loginwithemailButton.addEventListener('click', (event) => {
    event.preventDefault();
    loginwithphoneForm.style.display = "none";
    forgotpasswordlinkDiv.style.display = "block";
    loginwithusernameForm.style.display = "block";
  });

  phoneInput.addEventListener('input', async () =>{
    const phonePattern = /^[0-9]{10}$/;


    if (phonePattern.test(phoneInput.value)) {

      phoneError.style.display = "none";

    } else {
      if(phoneInput.value == ""){
        phoneError.style.display = "none";
      }else{
        phoneError.innerText = "Invalid phone number";
        phoneError.style.display = "block";
      }
    }
  })

  otpInput.addEventListener("input", async (e) => {

    const otpValue = e.target.value;

    if (otpValue.length === 6) {

      const response = await fetch(`${cfg.backendUrl}/api/auth/verify-otp`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          country_code: country_code.value,
          phone_number: phoneInput.value,
          entered_otp: otpValue
        }),
      });

      const data = await response.json();

      if (response.ok) {
        verify_phone_otp_div.style.display = "none";
        phone_verification_error.style.display = "none";
        verifyphoneloginButton.innerText = "verified"
        resendOtp.style.display = "none";
        phoneError.style.display = "none";
        phoneInput.disabled = true;
        country_code.disabled = true;

        const response = await fetch(`${cfg.backendUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ country_code: country_code.value,  phone_number: phoneInput.value}),
        });
  
        const data = await response.json();
  
        if (response.ok) {
  
          clearStaleClientIdentity();
          if (data.role == "admin") {
            window.location.replace('/admin-dashboard');
          } else {
            clearStaleClientIdentity();
            window.location.replace('/dashboard');
          }
        } else {
          showToast(data.message, "#f44336");
        }
      } else {
        phoneInput.disabled = false;
        country_code.disabled = false;
        phone_verification_error.style.display = "block";
        phone_verification_error.innerText = data.error
      }

    } else {
      phone_verification_error.style.display = "none";
    }

  })

  resendOtp.addEventListener("click", async (event) => {
    event.preventDefault();

    if (otpcountdown === 0) {
      try {
        const isphonenumverified = await fetch(`${cfg.backendUrl}/api/auth/check-isverified-phone-number`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            country_code: country_code.value,
            phone_number: phoneInput.value,
          }),
        });

        if (isphonenumverified.status == 200) {
          verifyphoneloginButton.disabled = true;
          phoneInput.disabled = true;
          country_code.disabled = true;

          const response = await fetch(`${cfg.backendUrl}/api/auth/verify-phone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              country_code: country_code.value,
              phone_number: phoneInput.value,
            }),
          });

          const data = await response.json();

          if (response.ok) {
            otpInput.placeholder = "Enter resend otp"
            verify_phone_otp_div.style.display = "block";
            resendOtp.style.display = "none"
            showToast('Resend otp sent successfully.', "#4caf50");
          } else {
            phoneError.style.display = "block";
            phoneError.innerText = data.error || data.message || 'An error occurred';
          }
        }
      } catch (error) {
        phoneError.style.display = "block";
        phoneError.innerText = 'Failed to connect to the server. Please try again.';
      }
    } else {
      phoneError.style.display = "block";
      phoneError.innerText = 'Please wait for the otp countdown to finish.';
    }
  });


  verifyphoneloginButton.addEventListener('click', async (event) => {
    event.preventDefault();
  
    try {
      const phoneNumber = phoneInput.value.trim();
      const phoneErrorMessage = phoneError;
  
      if (phoneNumber.length !== 10 || isNaN(phoneNumber)) {
        phoneErrorMessage.innerText = "Invalid phone number";
        phoneErrorMessage.style.display = "block";
        return; 
      }
  
      phoneErrorMessage.style.display = "none";
      verifyphoneloginButton.disabled = true;
  
      const response = await fetch(`${cfg.backendUrl}/api/auth/check-isverified-phone-number`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          country_code: country_code.value.trim(),
          phone_number: phoneNumber,
        }),
      });
  
      if (response.ok) {

        const login_response = await fetch(`${cfg.backendUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ country_code: country_code.value,  phone_number: phoneInput.value}),
        });
  
        const login_data = await login_response.json();

        if (login_response.status == 403) {
          $("#banModalLabel").text('Account Access Denied');
          $("#ban-info-content").html(`
            <p>${login_data.message}</p>
            <p><strong>Reason:</strong> ${login_data.banReason}</p>
            <p>${login_data.banType ? `<strong>Ban Duration: </strong> ${login_data.banType}`: `<strong>Expires on: </strong>${new Date(login_data.banExpires).toLocaleDateString()}`}</p>
            <p>If you would like to discuss this ban or need further assistance, feel free to, <a href="${config.frontend_url}/contact" target="_blank" style="color: #2c5517; text-decoration: underline;">contact us</a>.</p>
          `);
          $("#banModal").modal('show'); 
          verifyphoneloginButton.disabled = false;
        }else if(login_response.status == 401){
          phoneErrorMessage.innerText = login_data.message;
          phoneErrorMessage.style.display = "block";
          verifyphoneloginButton.disabled = false;
        }else{
          const response = await fetch(`${cfg.backendUrl}/api/auth/verify-phone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              country_code: country_code.value,
              phone_number: phoneInput.value,
            }),
          });
  
          const data = await response.json();
  
          if (response.ok) {
            country_code.disabled = true
            phoneInput.disabled = true
            verifyphoneloginButton.disabled = true
            verify_phone_otp_div.style.display = "block"
            phoneError.style.display = "none";
            resendOtp.style.display = "block";
            updateResendOtp()
            showToast('OTP sent successfully.', "#4caf50");
          }else{
            verifyphoneloginButton.disabled = false
            phoneInput.disabled = false;
            country_code.disabled = false;
            verify_phone_otp_div.style.display = "none";
            phoneError.style.display = "block";
            phoneError.innerText = data.error || data.message || 'An error occurred';
          }
        }

      } else {
        phoneErrorMessage.innerText = "This phone number is not registered. Please sign up to create an account.";
        phoneErrorMessage.style.display = "block";
        verifyphoneloginButton.disabled = false
      }
    } catch (error) {
      showToast('An unexpected error occurred. Please try again.', "#f44336");
    }
  });
  

  loginwithusernameForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    loginButton.disabled = true;
    loginButton.textContent = 'Logging in';

    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    try {
      const response = await fetch(`${cfg.backendUrl}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {

        if (data.role == "admin") {
          clearStaleClientIdentity();
            window.location.replace('/admin-dashboard');
        } else {
          clearStaleClientIdentity();
            window.location.replace('/dashboard');
        }
      } else if (response.status == 403) {
        $("#banModalLabel").text('Account Access Denied');
        $("#ban-info-content").html(`
          <p>${data.message}</p>
          <p><strong>Reason:</strong> ${data.banReason}</p>
          <p>${data.banType ? `<strong>Ban Duration: </strong> ${data.banType}`: `<strong>Expires on: </strong>${new Date(data.banExpires).toLocaleDateString()}`}</p>
          <p>If you would like to discuss this ban or need further assistance, feel free to, <a href="${config.frontend_url}/contact" target="_blank" style="color: #2c5517; text-decoration: underline;">contact us</a>.</p>
        `);
        $("#banModal").modal('show'); 
      } else {
        showToast(data.message, "#f44336");
      }
    } catch (error) {
      showToast('An unexpected error occurred', "#f44336");
    } finally {
      loginButton.disabled = false;
      loginButton.textContent = 'Login';
    }
  });
});


function showToast(message, color) {
  Toastify({
    text: message,
    offset: {
      y: "5rem",
    },
    duration: 1500,
    newWindow: true,
    close: true,
    gravity: "top",
    position: "right",
    stopOnFocus: true,
    style: {
      background: color,
    },
    onClick: function(){}
  }).showToast();
}