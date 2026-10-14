document.addEventListener('DOMContentLoaded', function () {
  const cfg = window.config;
  if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }
    const form = document.getElementById('forgot-password-form');
    const submitButton = document.getElementById('ForgotPassword');
    const resendEmailText = document.getElementById('resendEmailText');
    const resendEmailLink = document.getElementById('resendEmailLink');

    async function submitHandler(isResendRequest = false) {
        const emailInput = document.getElementById('email');
        const emailError = document.getElementById('emailError');
        const email = emailInput.value.trim();
        const data = { email: email, isResendRequest };
        let isValid = true;
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

        if (!emailRegex.test(email)) {
            emailInput.classList.add('is-invalid');
            isValid = false;
        } else {
            emailInput.classList.remove('is-invalid');
        }

        if (!isValid) {
            return;
        }

        submitButton.disabled = true;
        resendEmailText.style.display = "none";
        submitButton.textContent = isResendRequest ? "Resending email" : "Verifying account";
        

        try {
            const response = await fetch(`${cfg.backendUrl}/api/auth/forgot-password`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(data),
            });

            const result = await response.json();

            if (response.ok) {
                emailInput.value = "";
                showToast("Check your email for the password reset link", "#4caf50");
                resendEmailText.style.display = "none"; 
            } else {
                if (result.canResend) {
                    resendEmailText.style.display = "block";
                }
                if (result.field === 'email') {
                    emailInput.classList.add('is-invalid');
                    emailError.textContent = result.message;
                }
                if (result.field === 'notVerified') {
                    showToast(result.message, "#f44336");
                } else if (result.message) {
                    showToast(result.message, "#f44336");
                }
            }
        } catch (error) {
            resendEmailText.style.display = "none";
            showToast('An unexpected error occurred', "#f44336");
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = "Continue";
        }
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        submitHandler(); 
    });

    resendEmailLink.addEventListener('click', function (e) {
        e.preventDefault();
        submitHandler(true); 
    });
});

function showToast(message, color) {
    Toastify({
        text: message,
        offset: { y: "5rem" },
        duration: 1500,
        newWindow: true,
        close: true,
        gravity: "top",
        position: "right",
        stopOnFocus: true,
        style: { background: color },
        onClick: function(){}
    }).showToast();
}
