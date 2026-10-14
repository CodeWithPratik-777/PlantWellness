$(document).ready(function() {
    function retrieveUserData(){        
        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-user-data`,
            method: 'GET',
            xhrFields: {
                withCredentials: true 
            },
            success: function(data) {
                if (data.success) {
                    
                    const displayUsername = data.role === 'admin' 
                    ? `${data.username} <i class="fas fa-check-circle" style="color: #33621c;"></i>` 
                    : data.username;

                    $('#current-username').html(displayUsername);
                    $('#profile-pic-preview').attr('src', config.assetUrl(data.profilePicture));
                } else {
                    $('#current-username').val("Unable to load...");
                }
            },
            error: function(error) {
                console.error('Error:', error);
            }
        });
    }

    retrieveUserData();

    $('#change-username-form').on('submit', function(event) {
        event.preventDefault();
        const usernameRegex = /^[a-zA-Z][0-9a-zA-Z]{1,14}$/;
    
        const newUsername = $('#new-username').val();
        if (!usernameRegex.test(newUsername)) {
            $('#new-username').addClass('is-invalid');
            return;
        } else {
            $('#new-username').removeClass('is-invalid');
        }
    
        $.ajax({
            url: `${config.backendUrl}/api/auth/change-username`,
            method: 'POST',
            xhrFields: { withCredentials: true },
            contentType: 'application/json',
            data: JSON.stringify({ username: newUsername.toLowerCase() }),
            success: function(data) {
                if (data.success) {
                    retrieveUserData();
                    showToast(data.message, "#4caf50");
                    $('#new-username').val(''); 
                } else {
                    $('#new-username').addClass('is-invalid');
                    $('.invalid-feedback').text(data.message)
                }
            },
            error: function(xhr) {
                const errorResponse = JSON.parse(xhr.responseText);
                $('#new-username').addClass('is-invalid');
                    $('.invalid-feedback').text(errorResponse.message || "An unknown error occurred.")
            }
        });
    });
    

    $('#change-profile-pic-form').on('submit', function(event) {
        event.preventDefault();
        const profilePicInput = $('#profile-pic')[0];
        const file = profilePicInput.files[0];
        if (!file) {
            showToast('Please choose a profile picture first.', '#b45309');
            return;
        }
        if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
            showToast('Please choose a JPG or PNG image.', '#b45309');
            return;
        }
        const formData = new FormData();
        formData.append('profilePic', file);
        
        $.ajax({
            url: `${config.backendUrl}/api/auth/change-profile-picture`,
            method: 'POST',
            xhrFields: { withCredentials: true },
            contentType: false,
            processData: false, 
            data: formData,
            success: function(data) {
                const updatedUrl = data.profilePicture ? config.assetUrl(data.profilePicture) : null;
                if (updatedUrl) {
                    $('#profile-pic-preview').attr('src', `${updatedUrl}?v=${Date.now()}`);
                    $('#dashboard-profile-pic').attr('src', `${updatedUrl}?v=${Date.now()}`);
                }
                retrieveUserData();
                showToast(data.message || 'Profile picture updated successfully.', '#33621c');
            },
            error: function(xhr) {
                console.error('Profile picture update failed:', xhr.responseJSON || xhr.responseText);
                showToast(xhr.responseJSON?.message || 'We could not update your profile picture. Please try again.', '#b42318');
            }
        });
        
        profilePicInput.value = '';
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
