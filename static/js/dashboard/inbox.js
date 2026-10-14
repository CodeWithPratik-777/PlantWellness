$(document).ready(function () {
    function checkAuth() {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: `${config.backendUrl}/api/auth/check`,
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
    

    function retrieve_user_inbox() {
        $('#content').css('height', '100vh');
        $('#loading').show();

        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-user-inbox`,
            method: 'GET',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                $('#loading').hide();
                $('#content').css('height', 'auto');

                if (data.success) {
                    const container = $('#inbox-container').html('');
                    const inboxMessages = data.data.inbox;

                    if (inboxMessages.length === 0) {
                        $('#inbox-container').html(`
                            <div class="container d-flex justify-content-center align-items-center min-vh-100" style="height: 100vh;">
                                <div class="text-center">
                                    <div class="icon-container">
                                        <i class="fas fa-inbox"></i>
                                    </div>
                                    <p class="mt-3 text-muted">Your inbox is currently empty.</p>
                                </div>
                            </div>
                        `);
                    } else {
                        inboxMessages.reverse().forEach(item => {
                            const formatIcons = {
                                info: '<i class="fas fa-info-circle text-info"></i>',
                                warning: '<i class="fas fa-exclamation-circle text-warning"></i>',
                                danger: '<i class="fas fa-times-circle text-danger"></i>'
                            };

                            const viewInboxButton = item.message.length > 200 ? `<button class="btn inbox-view-btn" data-message="${item.message}">View</button>` : '';

                            const messageIcon = formatIcons[item.format] || '';

                            const inboxcardHtml = `
                            <div class="container">
                                <div class="content">
                                    <div class="message-list">
                                        <div class="inbox-message-card">
                                            <div class="inbox-message-header">
                                                <span class="sender"><img src="${config.assetUrl(item.sender_profile_pic)}" class="rounded-circle" style="object-fit: cover;" width="45" height="45"> ${item.sender_username}</span>
                                                <span class="date">${new Date(item.message_date).toLocaleString()}</span>
                                            </div>
                                            <div class="message-body">
                                                <p class="message-snippet">${messageIcon} - ${item.message.length > 200 ? item.message.substring(0, 200) + '...' : item.message}</p>
                                            </div>
                                            <div class="message-footer">
                                                ${viewInboxButton}
                                                <button class="btn inbox-delete-btn" data-id="${item._id}">Delete</button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>`;
                            container.append(inboxcardHtml);
                        });
                    }
                } else {
                    $('#inbox-container').html(`
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="height: 100vh;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-exclamation-circle fa-3x"></i>
                                </div>
                                <p class="mt-3 text-muted">${data.message}</p>
                            </div>
                        </div>
                    `);
                }
            },
            error: function (error) {
                $('#loading').hide();
                $('#content').css('height', 'auto');
                console.error('Error:', error);
            }
        });
    }

    $('#inbox-container').on('click', '.inbox-view-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const message = $(this).data('message');
                $("#inbox-info-content").text(message);
                $('#viewModal').modal('show');
            } else {
                $('#viewModal').modal('hide');
            }
        });
    });

    $('#inbox-container').on('click', '.inbox-delete-btn', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                const messageId = $(this).data('id');

                Swal.fire({
                    title: 'Are you sure?',
                    text: 'Do you want to delete this message?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, delete it!',
                    cancelButtonText: 'No, keep it',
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
                            url: `${config.backendUrl}/api/auth/delete-inbox-message`,
                            method: 'DELETE',
                            contentType: 'application/json', 
                            data: JSON.stringify({ messageId: messageId }), 
                            xhrFields: {
                                withCredentials: true
                            },
                            success: function (data) {
                                if (data.success) {
                                    retrieve_user_inbox();
                                } else {
                                    showToast(data.message,"#f44336")
                                }
                            },
                            error: function (error) {
                                showToast("There was an error deleting the message.", "#f44336")
                            }
                        });
                    }
                })
            }
        });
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

    retrieve_user_inbox();
});
