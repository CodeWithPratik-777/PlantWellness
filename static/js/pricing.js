$(document).ready(function () {
    const cfg = window.config;
    if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }

    // Resolve the signed-in user's real plan instead of assuming everyone is free.
    $.ajax({
        url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
        method: 'GET', xhrFields: { withCredentials: true }
    }).done(function (userData) {
        if (userData && String(userData.activePlan || '').toLowerCase() === 'premium') {
            const button = $('#upgrade-to-premium, #active-plan');
            button.text('Active').attr({ 'aria-disabled': 'true', tabindex: '-1' })
                .addClass('btn btn-secondary disabled active-plan-button')
                .prop('disabled', true).off('click');
            $('#upgrade-to-premium').removeAttr('id');
        }
    });

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('paymentFailure')) {
        showToast("Payment was unsuccessful. Please try again.", "#f44336");
        history.replaceState({}, document.title, "/pricing");
    } else if (urlParams.has('paymentSuccessful')) {  
        showToast("Premium plan activated successfully!", "#4caf50"); 
        history.replaceState({}, document.title, "/pricing");

        $("#upgrade-to-premium")
        .text("Active Plan")  
        .addClass("btn btn-secondary disabled")  
        .prop("disabled", true);

    }

    function checkAuth() {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: `${cfg.backendUrl}/api/auth/check`,
                method: 'GET',
                xhrFields: {
                    withCredentials: true
                },
                success: function (data) {
                    if (data.isAuthenticated) {
                        resolve({ "Auth": true });
                    } else {
                        resolve({ "Auth": false });
                    }
                },
                error: function () {
                    resolve({ "Auth": false });
                }
            });
        });
    }

    $('#upgrade-to-premium').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                $.ajax({
                    url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
                    method: 'GET',
                    xhrFields: {
                        withCredentials: true
                    }
                }).done(userData => {
                    const requestData = {
                        mobileNumber: userData.phone || '', 
                        amount: 149
                    };
    
                    $.ajax({
                        url: `${cfg.backendUrl}/api/auth/create-order`,
                        method: 'POST',
                        xhrFields: {
                            withCredentials: true
                        },
                        contentType: "application/json",
                        data: JSON.stringify(requestData)
                    }).done(orderResponse => {
                        window.location.href = orderResponse.url;
                    }).fail(error => {
                        const errorMessage = error.responseJSON?.message || error.responseText || 'Error while processing transaction.';
                        showToast(errorMessage, "#f44336");
                    });
    
                }).fail(() => {
                    showToast('Something went wrong. Please try again.', "#f44336");
                });
    
            } else {
                window.location.href = '/login';
            }
        });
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
        onClick: function () { }
    }).showToast();
}