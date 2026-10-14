document.getElementById('contactForm').addEventListener('submit', function(event) {
    event.preventDefault(); 

    const emailInput = document.getElementById('email');
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const formData = {
        name: document.getElementById('name').value,
        email: emailInput.value,
        message: document.getElementById('message').value
    };

    const submitButton = document.getElementById('Contact');

    submitButton.textContent = 'Sending';
    submitButton.disabled = true;

    let isValid = true;

    if (!emailRegex.test(formData.email)) {
        emailInput.classList.add('is-invalid');
        isValid = false;
    } else {
        emailInput.classList.remove('is-invalid');
    }

    if (!isValid) {
        submitButton.textContent = 'Submit';
        submitButton.disabled = false;
        return;
    }

    fetch(`${window.config.backendUrl}/api/auth/contact`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(formData)
    })
    .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Unable to send your message.');
        return data;
    })
    .then(data => {
        if (data.success) {
            showToast("Thank you! We'll respond soon.", "#4caf50");
            document.getElementById('contactForm').reset(); 
        } else {
            showToast(data.message || "Could not send. Please try again.", "#c44f3d");
        }
    })
    .catch(error => {
        showToast('An error occurred: ' + error.message, "#f44336");
    })
    .finally(() => {
        submitButton.textContent = 'Submit';
        submitButton.disabled = false;
    });
});

function showToast(message, color) {
    Toastify({
        text: message,
        offset: {
            y: "5rem",
        },
        duration: 2000,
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
