document.addEventListener('DOMContentLoaded', function () {
  const cfg = window.config;
  if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }
    const form = document.getElementById('reset-password-form');
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirm-password');
    const passwordError = document.getElementById('PasswordError');
    const confirmPasswordError = document.getElementById('ConfirmPasswordError');
    const updatePasswordButton = document.getElementById('UpdatePassword');

    form.addEventListener('submit', async function (event) {
        event.preventDefault();

        const password = passwordInput.value.trim();
        const confirmPassword = confirmPasswordInput.value.trim();
        let valid = true;

        passwordError.textContent = '';
        confirmPasswordError.textContent = '';

        if (password !== confirmPassword) {
            confirmPasswordInput.classList.add('is-invalid');
            confirmPasswordError.textContent = 'Passwords do not match.';
            confirmPasswordError.style.display = 'block';
            valid = false;
        } else {
            confirmPasswordInput.classList.remove('is-invalid');
            confirmPasswordError.style.display = 'none';
        }

        if (!valid) {
            return;
        }

        updatePasswordButton.disabled = true;
        updatePasswordButton.textContent = 'Updating password...';

        const token = new URLSearchParams(window.location.search).get('token');
        const data = { password: password };

        try {
            const response = await fetch(`${cfg.backendUrl}/api/auth/reset-password/${token}`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(data),
            });

            const result = await response.json();

            if (response.ok) {
                passwordInput.value = '';
                confirmPasswordInput.value = '';
                showToast('Password has been reset successfully.', "#4caf50");
                setTimeout(() => {
                    window.location.href = '/login';
                }, 1700);
            } else {
                if (result.field === 'password') {
                    passwordInput.classList.add('is-invalid');
                    passwordError.textContent = result.message;
                    passwordError.style.display = 'block';
                } else if (result.message) {
                    showToast(result.message, "#f44336");
                }
            }
        } catch (error) {
            showToast('Something went wrong. Please try again.', "#f44336");
        } finally {
            updatePasswordButton.disabled = false;
            updatePasswordButton.textContent = 'Change password';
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
