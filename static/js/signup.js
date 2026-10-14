document.addEventListener('DOMContentLoaded', async function () {
  const cfg = window.config;
  if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }
  const signupForm = document.querySelector('#signup-form');
  const submitButton = signupForm.querySelector('button[type="submit"]');
  const signupFormDiv = document.querySelector('#signup-form-card');
  const accountConfirmationDiv = document.querySelector('#account-confirmation-div');
  const phoneInput = document.getElementById("phone");
  const otpInput = document.getElementById("otp");
  const phoneError = document.getElementById("phone-error");
  const verifyPhoneBtn = document.getElementById("verify-phone");
  const country_code = document.getElementById("country-code");
  const verify_phone_otp_div = document.getElementById("verify-phone-otp-div");
  const phone_verification_error = document.getElementById("phone-verification-error");
  const resendOtp = document.getElementById("resend-otp");

  let otpcountdown = 15;
  let phonenumberverifyed = false;
  let ispreviouslyverifiedphonenum = false;

  window.onload = async () => {
      const code = localStorage.getItem("verified-phone-number-code")

      const isphonenumverified = await fetch(`${cfg.backendUrl}/api/auth/check-isverified-phone-number`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code
        }),
      });

      const data = await isphonenumverified.json()

      if (isphonenumverified.status == 200) {
        country_code.options[0].value = data.phone.substring(0,3);
        phoneInput.value = data.phone.substring(3);
        phoneInput.disabled = true;
        country_code.disabled = true;
        verifyPhoneBtn.disabled = true;
        verifyPhoneBtn.value = "verified"
        ispreviouslyverifiedphonenum = true;
      }
  }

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

  resendOtp.addEventListener("click", async (event) => {
    event.preventDefault();

    if (otpcountdown === 0) {
      try {
        const isphonenumverified = await fetch(`${cfg.backendUrl}/api/auth/check-isverified-phone-number`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            country_code: country_code.value,
            phone_number: phoneInput.value,
          }),
        });

        if (isphonenumverified.status == 200) {
          phoneError.style.display = "block";
          phoneError.innerText = 'This phone number is already verified and cannot be used to sign up again.'
        } else {
          verifyPhoneBtn.disabled = true;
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

  phoneInput.addEventListener("input", async () => {
    const phonePattern = /^[0-9]{10}$/;

    if (phonePattern.test(phoneInput.value.trim())) {


      const isphonenumverified = await fetch(`${cfg.backendUrl}/api/auth/check-isverified-phone-number`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          country_code: country_code.value,
          phone_number: phoneInput.value,
        }),
      });

      const data = await isphonenumverified.json();

      if (isphonenumverified.status == 200) {
        verifyPhoneBtn.style.display = "none";
        phoneError.innerText = data.message;
        phoneError.style.display = "block";
      } else {
        verifyPhoneBtn.style.display = "block";
        phoneError.style.display = "none";
      }

      verifyPhoneBtn.disabled = false;

    } else {
      if (phoneInput.value == "") {
        phoneError.style.display = "none";
      } else {
        phoneError.innerText = "Invalid phone number";
        phoneError.style.display = "block";
      }
    }
  });

  otpInput.addEventListener("input", async (e) => {

    const otpValue = e.target.value;

    if (otpValue.length === 6) {

      const response = await fetch(`${cfg.backendUrl}/api/auth/verify-otp`, {
        method: 'POST',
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
        
        if (data.reloadCode) {
          localStorage.setItem('verified-phone-number-code', `${data.reloadCode}`);
        }

        verify_phone_otp_div.style.display = "none";
        phone_verification_error.style.display = "none";
        verifyPhoneBtn.value = "verified"
        phonenumberverifyed = true;
        resendOtp.style.display = "none"
        phoneError.style.display = "none";
        verifyPhoneBtn.disabled = true;
        phoneInput.disabled = true;
        country_code.disabled = true;
      } else {
        verifyPhoneBtn.disabled = true;
        phoneInput.disabled = false;
        country_code.disabled = false;
        phone_verification_error.style.display = "block";
        phone_verification_error.innerText = data.error
      }

    } else {
      phone_verification_error.style.display = "none";
    }

  })

  verifyPhoneBtn.addEventListener("click", async () => {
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
        phoneError.style.display = "block";
        phoneError.innerText = 'This phone number is already verified and cannot be used to sign up again.'
      } else {
        verifyPhoneBtn.disabled = true;
        phoneInput.disabled = true;
        country_code.disabled = true;

        const response = await fetch(`${cfg.backendUrl}/api/auth/verify-phone`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            country_code: country_code.value,
            phone_number: phoneInput.value,
          }),
        });

        const data = await response.json();

        if (response.ok) {
          resendOtp.style.display = "block"
          verify_phone_otp_div.style.display = "block";
          phoneError.style.display = "none";
          updateResendOtp();
          showToast('OTP sent successfully.', "#4caf50");
        } else {
          phoneInput.disabled = false;
          country_code.disabled = false;

          resendOtp.style.display = "none"
          verify_phone_otp_div.style.display = "none";
          phoneError.style.display = "block";
          
          phoneError.innerText = data.error || data.message || 'An error occurred';
        }
      }
    } catch (error) {
      phoneError.style.display = "block";
      phoneError.innerText = 'Failed to connect to the server. Please try again.';
    }
  });

  signupForm.addEventListener('submit', async (event) => {
    event.preventDefault();


    const username = document.getElementById('username');
    const email = document.getElementById('email');
    const password = document.getElementById('password');

    const usernameRegex = /^[a-zA-Z][0-9a-zA-Z]{1,14}$/;
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const phonePattern = /^[0-9]{10}$/;

    let isValid = true;

    if (!usernameRegex.test(username.value)) {
      username.classList.add('is-invalid');
      isValid = false;
    } else {
      username.classList.remove('is-invalid');
    }

    if (!emailRegex.test(email.value)) {
      email.classList.add('is-invalid');
      isValid = false;
    } else {
      email.classList.remove('is-invalid');
    }


    if (!phonePattern.test(phoneInput.value)) {
      phoneError.style.display = "block";
      phoneError.innerText = 'Invalid phone number'
      isValid = false;
    } else {
      if (!phonenumberverifyed && !ispreviouslyverifiedphonenum) {
        phoneError.style.display = "block";
        phoneError.innerText =
          phoneError.innerText === 'This phone number is already verified and cannot be used to sign up again.'
            ? 'This phone number is already verified and cannot be used to sign up again.'
            : 'Phone number is not verified.';
        isValid = false;
      }
    }

    if (!isValid) {
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Signing Up";
    password.classList.remove('is-invalid');

    try {

      const response = await fetch(`${cfg.backendUrl}/api/auth/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.value.toLowerCase(),
          email: email.value,
          password: password.value,
          phone: phoneInput.value,
          country_code: country_code.value,
        })
      });

      const data = await response.json();

      if (response.ok) {
        username.value = "";
        email.value = "";
        password.value = "";

        signupFormDiv.classList.add('hide');
        accountConfirmationDiv.classList.remove('hide');

        await fetch(`${cfg.backendUrl}/api/auth/remove-verified-phone-code`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            code: localStorage.getItem("verified-phone-number-code"),
          })
        });

        ispreviouslyverifiedphonenum = false;
        localStorage.removeItem("verified-phone-number-code")

      } else {
        if (data.field === 'username') {
          $(username).addClass('is-invalid');
          $(username).siblings('.invalid-feedback').text(data.message);
        } else if (data.field === 'email') {
          $(email).addClass('is-invalid');
          $(email).siblings('.invalid-feedback').text(data.message);
        } else if (data.field === 'password') {
          $(password).addClass('is-invalid');
          $(password).siblings('.invalid-feedback').text(data.message);
        } else {
          $(username).addClass('is-invalid');
          $(email).addClass('is-invalid');
          $('.invalid-feedback').text(data.message);
          password.classList.remove('is-invalid');

        }
        if (!data.message) showToast('Signup failed. Please try again.', "#f44336");

      }

    } catch (error) {
      showToast('An unexpected error occurred. Please try again later.', "#f44336");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Signup";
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
    onClick: function () { }
  }).showToast();
}
