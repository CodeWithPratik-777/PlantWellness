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
                    resolve({ "Auth": data.isAuthenticated });
                },
                error: function () {
                    resolve({ "Auth": false });
                }
            });
        });
    }

    function renderFeedbacks(){
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-users-feedbacks`,
            method: 'GET',
            dataType: 'json',
            xhrFields: {
                withCredentials: true
            },
            success: function (data) {
                const container = $('#manage-user-feebacks-container').html('');
        
                if (data.data.length === 0) {
                    $(container).html(`
                        <div class="container d-flex justify-content-center align-items-center min-vh-100" style="padding-top: 20%;">
                            <div class="text-center">
                                <div class="icon-container">
                                    <i class="fas fa-star"></i>
                                </div>
                                <p class="mt-3 text-muted">No feedbacks available.</p>
                            </div>
                        </div>
                    `);
                } else {
                    data.data.reverse().forEach(item => {
                        const cardHtml = `
                            <div class="col-md-6 col-lg-4 mb-3" style="min-width: -webkit-fill-available;">
                                <div class="user-card">
                                    <div class="disease-details">
                                        <h5 class="disease-name">${item.predicted_label}</h5>
                                        <p class="feedback-count">
                                            😊 Happy: ${item.feedback_counts.happy} | 😔 Sad: ${item.feedback_counts.sad} | 😐 Neutral: ${item.feedback_counts.neutral}
                                        </p>
                                    </div>
                                    <div class="user-actions" style="margin-left: auto;">
                                        <button class="btn btn-delete feedback-delete-btn" data-id="${item._id}">
                                            <i class="fas fa-trash-alt"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        `;
        
                    container.append(cardHtml);
                    });
                }
            },
            error: function (jqXHR) {
                const errorMessage = jqXHR.responseJSON?.message || 'An error occurred while trying to retrieve banned users.';
                showToast(errorMessage, '#b42318');
            }
        });
    }

    $("#manage-user-feebacks-container").on("click",'.feedback-delete-btn', function (){
        checkAuth().then(result => {
            if (result.Auth) {
                Swal.fire({
                    title: 'Are you sure?',
                    text: 'Do you want to delete this feedback?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonText: 'Yes, delete it!',
                    cancelButtonText: 'No',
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
                        const id = $(this).data("id");
                        $.ajax({
                            url: `${config.backendUrl}/api/auth/delete-feedback`,
                            type: 'DELETE',
                            xhrFields: { withCredentials: true },
                            data: { id: id},
                            success: function (response) {
                                renderFeedbacks();
                            },
                            error: function (err) {
                                showToast(err.responseJSON?.error || err.responseJSON?.message || "Something went wrong.", "#f44336");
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

    renderFeedbacks();
});