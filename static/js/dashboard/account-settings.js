$(document).ready(function() {

    $.ajax({
        url: `${config.backendUrl}/api/auth/checkIsPhoneNumPublicly`,
        type: 'GET',
        xhrFields: {
            withCredentials: true
        },  
        success: function (response) {
            console.log(response.isPhoneNumPublicly);
            
            if (response.isPhoneNumPublicly) {
                $('#toggleCommunityPhoneNum').prop('checked', true);
            } else {
                $('#toggleCommunityPhoneNum').prop('checked', false);
            }
        },
        error: function (xhr, status, error) {
            showToast("Internal server error", "#f44336");
        }
    });

    function checkAuth() {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: `${config.backendUrl}/api/auth/check`,
                method: 'GET',
                xhrFields: {
                    withCredentials: true
                },
                success: function (data) {
                    resolve({ "Auth": data.isAuthenticated });
                },
                error: function () {
                    resolve({ "Auth": false });
                }
            });
        });
    }

    $('#toggleCommunityPhoneNum').on('click', function () {
        const isChecked = $(this).prop('checked');
    
        $.ajax({
            url: `${config.backendUrl}/api/auth/showPhoneNumPublicly`,
            type: 'POST',
            xhrFields: {
                withCredentials: true
            },
            data: { showPhoneNumPublicly: isChecked },  
            success: function (response) {
                showToast(response.message, "#4caf50");
            },
            error: function (xhr, status, error) {
                showToast("Internal server error", "#f44336");
            }
        });
    });  

    $('#deleteAccountBtn').on('click', function () {

        checkAuth().then(result => {
            if (result.Auth) {
                Swal.fire({
                    title: 'Confirm account deletion?',
                    text: 'All your posts, history, and data will be permanently removed. This action cannot be undone.',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, Delete My Account',
                    cancelButtonText: 'Cancel',
                    reverseButtons: true,
                    hideClass: {
                        popup: 'swal2-no-animation',
                    },
                    customClass: {
                        confirmButton: 'custom-confirm-button',
                        cancelButton: 'custom-cancel-button'
                    }
                }).then((result) => {
                    if (result.isConfirmed) {
                        $.ajax({
                            url: `${config.backendUrl}/api/auth/delete-account`,
                            method: 'DELETE',
                            dataType: 'json',
                            xhrFields: {
                                withCredentials: true 
                            },
                            success: function(data) {                    
                                window.location.href = '/';
                            },
                            error: function(jqXHR) {
                                console.error('Error deleting account:', jqXHR);
                                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while trying to delete your account.';
                                showToast(errorMessage, '#b42318');
                            }
                        });
                    }
                })
            }
        })
    });

    function showToast(message, color) {
        Toastify({
            text: message,
            offset: { y: "5rem" },
            duration: 1500,
            close: true,
            gravity: "top",
            position: "right",
            style: { background: color }
        }).showToast();
    }
});
