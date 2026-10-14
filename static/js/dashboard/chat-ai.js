
$(document).ready(function () {
    const cfg = window.config;
    if (!cfg || !cfg.backendUrl) { console.error('PlantWellness configuration failed to load.'); return; }

    function escapeHTML(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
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

    function sendResponseToBot() {

        $.ajax({
            url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
            method: 'GET',
            xhrFields: {
                withCredentials: true
            }
        }).done(userData => {
            if (userData.activePlan === 'free' && userData.argoAiLimit === 0) {
                showToast("Daily Limit reached! Upgrade to premium to continue.", "#f44336");
            } else {
                let message = $("#userInput").val().trim();
                let encodeMessage = message;

                if (message === "") {
                    $('#userInput').addClass('is-invalid');
                    return;
                } else if (message.length > 200) {
                    showToast("Your message exceeds the character limit!", "#f44336");
                    return;
                }

                $("#sendMessage").prop("disabled", true);
                $("#userInput").prop("disabled", true);
                $('#userInput').removeClass('is-invalid');

                let profilePicturePath = "";

                $.ajax({
                    url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
                    method: 'GET',
                    xhrFields: {
                        withCredentials: true
                    },
                    success: function (data) {
                        profilePicturePath = data.profilePicture || "/static/images/user profile pictures/default-profile-picture.png";

                        const controller = new AbortController();
                        const timeoutId = setTimeout(() => controller.abort(), 45000);

                        fetch(`${cfg.backendUrl}/api/ai/agro-ai-chat`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            signal: controller.signal,
                            body: JSON.stringify({ prompt: encodeMessage })
                        })
                            .then(async response => {
                                const payload = await response.json().catch(() => ({}));
                                if (!response.ok || payload.status === 'error') throw new Error(payload.response || payload.message || 'Agro-AI request failed.');
                                return { ok: true, response: payload.response || '' };
                            })
                            .then(data => {
                                clearTimeout(timeoutId);
                                if (data.ok) {
                                    $.ajax({
                                        url: `${cfg.backendUrl}/api/auth/update-argoai-limit`,
                                        method: 'GET',
                                        xhrFields: { withCredentials: true }
                                    }).always(function () {
                                        $("#newChatBotWindow").remove();

                                        const safeMessage = escapeHTML(message);
                                        const safeProfile = escapeHTML(cfg.assetUrl(profilePicturePath));
                                        const userMsg = `
                                            <div class="message user-message">
                                                <img src="${safeProfile}" alt="User">
                                                <div class="content" style="display:block;">${safeMessage}</div>
                                            </div>`;

                                        $("#chatBox").append(userMsg);
                                        $("#userInput").val("");

                                        const typingAnimation = `
                                            <div id="typingIndicator" class="message bot-message">
                                                <div class="content typing-dots"><span>.</span><span>.</span><span>.</span></div>
                                                <img src="/static/images/chatbot-gif.gif" alt="Agro-AI">
                                            </div>`;
                                        $("#chatBox").append(typingAnimation);
                                        $("#chatBox").scrollTop($("#chatBox")[0].scrollHeight);

                                        setTimeout(() => {
                                            $("#typingIndicator").remove();
                                            const botReply = `<div class="message bot-message">
                                                <div class="content" style="display:block;">${data.response || 'Agro-AI is temporarily unavailable. Please try again.'}</div>
                                                <img src="/static/images/chatbot-gif.gif" alt="Agro-AI">
                                            </div>`;
                                            $("#chatBox").append(botReply);
                                            $("#chatBox").scrollTop($("#chatBox")[0].scrollHeight);
                                        }, 700);

                                        $("#sendMessage").prop("disabled", false);
                                        $("#userInput").prop("disabled", false);
                                    });
                                }
                            })
                            .catch(error => {
                                clearTimeout(timeoutId);
                                $("#sendMessage").prop("disabled", false);
                                $("#userInput").prop("disabled", false);
                                const message = error.name === 'AbortError'
                                    ? 'Agro-AI took too long to respond. Please try again.'
                                    : (error.message || 'Agro-AI is temporarily unavailable.');
                                showToast(message, "#c44f3d");
                            });
                    },
                    error: function () {
                        $("#sendMessage").prop("disabled", false);
                        $("#userInput").prop("disabled", false);
                        showToast("Internal server error", "#f44336");
                    }
                });

            }
        })


    }


    $("#userInput").on("keypress", function (event) {
        if (event.which === 13) {
            checkAuth().then(result => {
                if (result.Auth) {
                    sendResponseToBot();
                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").css("display", "flex");
                }
            });
        }
    });

    $('#sendMessage').on('click', function () {
        checkAuth().then(result => {
            if (result.Auth) {
                sendResponseToBot();
            } else {
                $("body").css("overflow", "hidden");
                $("#popup-container").css("display", "flex");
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


})

