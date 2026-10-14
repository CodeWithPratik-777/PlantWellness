
$(document).ready(function () {
    // Bootstrap 4 modals can leave a stale backdrop/body state after switching
    // between dashboard modals. Keep the active modal above its backdrop and
    // clean up only when a modal has fully closed.
    $(document).on('show.bs.modal', '.modal', function () {
        if (this.parentElement !== document.body) {
            document.body.appendChild(this);
        }

        const modal = this;
        window.setTimeout(function () {
            const backdrops = document.querySelectorAll('.modal-backdrop');
            backdrops.forEach(function (backdrop, index) {
                backdrop.style.zIndex = '1040';
                if (index < backdrops.length - 1) {
                    backdrop.remove();
                }
            });
            modal.style.zIndex = '1050';
        }, 0);
    });

    $(document).on('hidden.bs.modal', '.modal', function () {
        // Do not clear the backdrop if another modal is still open.
        if ($('.modal.show').length === 0) {
            $('.modal-backdrop').remove();
            $('body').removeClass('modal-open').css('padding-right', '').css('overflow', '');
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

    let historyData = [];
    let userEmail;

    function fetchUserHistory() {
        $('#content').css('height', '100vh');
        $('#loading').show();
        $.ajax({
            url: `${config.backendUrl}/api/auth/history`,
            method: 'GET',
            dataType: 'json',
            xhrFields: { withCredentials: true },
            success: function (data) {
                historyData = data.userHistory;
                userEmail = data.userEmail;
                displayHistory(historyData);
            },
            error: function (jqXHR) {

                $('#content').css('height', 'auto');
                $('#loading').hide();
                $('#history-container').html(`
                    <div class="container d-flex justify-content-center align-items-center min-vh-100" style="height: 100vh;">
                        <div class="text-center">
                            <div class="icon-container">
                                <i class="fas fa-history"></i>
                            </div>
                            <p class="mt-3 text-muted">Your history is currently empty.</p>
                        </div>
                    </div>
                `);

            },
            complete: function () {
                $('#content').css('height', 'auto');
                $('#loading').hide();
            }
        });
    }

    function deleteHistoryEntry(id) {
        $.ajax({
            url: `${config.backendUrl}/api/auth/history/${id}`,
            method: 'DELETE',
            xhrFields: { withCredentials: true },
            success: function () {
                fetchUserHistory();
            },
            error: function () {
                alert('Unable to delete history record.');
            }
        });
    }


    function reportHistoryEntry(id) {
        const historyEntry = historyData.find(item => item._id === id);
        if (historyEntry) {
            $('#reportDiseaseName').text(historyEntry.disease_label);
            $('#reportModal').data('id', id).data('date', historyEntry.date);
            $('#contactEmail').text(userEmail);
            $('#additionalComments').val('');
            $('#reportModal').modal('show');
        }
    }

    function submitReportForm() {
        const additionalComments = $('#additionalComments').val().trim();
        if (!additionalComments) {
            $('#additionalComments').addClass('is-invalid');
            return;
        }
        $('#additionalComments').removeClass('is-invalid');

        const reportData = {
            historyEntryId: $('#reportModal').data('id'),
            diseaseLabel: $('#reportDiseaseName').text(),
            issueType: $('#predictionIssueType').val(),
            additionalComments,
            date: $('#reportModal').data('date')
        };

        const submitButton = $('#submitReport').text('Submitting Report').attr('disabled', true);

        $.ajax({
            url: `${config.backendUrl}/api/auth/report`,
            method: 'POST',
            xhrFields: { withCredentials: true },
            contentType: 'application/json',
            data: JSON.stringify(reportData),
            success: function () {
                showToast("Report sent successfully!", "#4caf50");
                $('#reportModal').modal('hide');
                fetchUserHistory();
            },
            error: function () {
                showToast("Error submitting report", "#f44336");
            },
            complete: function () {
                submitButton.text('Submit Report').attr('disabled', false);
            }
        });
    }

    function displayHistory(historyData) {
        const container = $('#history-container').html('');
        historyData.sort((a, b) => new Date(b.date) - new Date(a.date));

        historyData.forEach(item => {
            const rawPath = String(item.file_link || '').replace(/\\/g, '/');
            const imageUrl = rawPath
                ? config.assetUrl(rawPath.startsWith('/uploads/') ? rawPath : `/uploads/${rawPath.split('/').pop()}`)
                : '/static/images/Image-Not-Avaliable.jpg';

            const reportBtn = item.reported ? `
                <button class="btn custom-report-btn report-btn" data-id="${item._id}" disabled aria-disabled="true" title="This diagnosis has already been reported">
                    <i class="fas fa-check"></i> Reported
                </button>` : `
                <button class="btn custom-report-btn report-btn" data-id="${item._id}">
                    <i class="fas fa-flag"></i> Report
                </button>`;

            const cureBtn = !item.disease_label.toLowerCase().includes('healthy') &&
                (item.curePercentage !== 100 && item.cureLevel !== 100)
                ? `
                    <button class="btn custom-cure-btn cure-btn mt-2 w-100" data-id="${item._id}" data-info="${encodeURIComponent(item.disease_info)}">
                        <i class="fas fa-leaf"></i> Cure
                    </button>`
                : '';

            const cureProgressBar = !item.disease_label.toLowerCase().includes('healthy') && (item.curePercentage || item.cureLevel) ?
                (item.curePercentage === 100 || item.cureLevel === 100 ? `
                    <div class="progress mt-2">
                        <div class="progress-bar custom-progress-bar" role="progressbar" style="width: 100%" aria-valuenow="100" aria-valuemin="100" aria-valuemax="100">Cure Completed</div> 
                    </div>` : `
                    <div class="progress mt-2">
                        <div class="progress-bar custom-progress-bar progress-bar-striped progress-bar-animated" role="progressbar" style="width: ${item.curePercentage || item.cureLevel}%" aria-valuenow="${item.curePercentage || item.cureLevel}" aria-valuemin="0" aria-valuemax="100">
                            ${item.curePercentage || item.cureLevel}%
                        </div>
                    </div>`) : '';

            const cardHtml = `
                <div class="col-12 custom-col mb-4">
                    <div class="card h-100 shadow-sm">
                    <img src="${imageUrl}" class="card-img-top">
                    <div class="card-body">
                            <h5 class="card-title">${item.disease_label}</h5>
                            <p class="card-date text-muted">Date: ${new Date(item.date).toLocaleDateString()}</p>
                            </div>
                            <div class="card-footer">
                            <div class="btn-group w-100" role="group">
                                <button class="btn custom-view-btn view-btn" data-info="${encodeURIComponent(item.disease_info)}">
                                    <i class="fas fa-eye"></i> View
                                </button>
                                <button class="btn custom-delete-btn delete-btn" data-id="${item._id}">
                                    <i class="fas fa-trash-alt"></i> Delete
                                </button>
                                ${reportBtn}
                            </div>
                            <div class="btn-group w-100" role="group">
                                ${cureBtn} 
                                <button class="btn custom-soil-btn soil-btn mt-2 w-100" data-id="${item._id}" data-info="${encodeURIComponent(item.disease_info)}">
                                    <i class="fas fa-flask"></i>  Analyze Soil
                                </button>
                            </div>
                            ${cureProgressBar}
                        </div>
                    </div>
                </div>`;

            container.append(cardHtml);
        });

        $('.view-btn').on('click', function () {
            checkAuth().then(result => {
                if (result.Auth) {
                    const diseaseInfo = decodeURIComponent($(this).data('info'));
                    $('#disease-info-content').html(diseaseInfo);
                    $('#viewModal').modal('show');
                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                }
            }
            );

        });

        $('.delete-btn').on('click', function () {
            checkAuth().then(result => {
                if (result.Auth) {
                    Swal.fire({
                        title: '',
                        text: 'Are you sure you want to delete?',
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
                            deleteHistoryEntry($(this).data('id'));
                        }
                    });
                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                }
            });
        });



        $('.report-btn').on('click', function () {
            checkAuth().then(result => {
                if (result.Auth) {
                    reportHistoryEntry($(this).data('id'));
                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                }
            }
            );
        });

        $('.cure-btn').on('click', function () {
            checkAuth().then(result => {
                if (result.Auth) {
                    $.ajax({
                        url: `${config.backendUrl}/api/auth/retrieve-user-data`,
                        method: 'GET',
                        xhrFields: {
                            withCredentials: true
                        }
                    }).done(userData => {
                        if (userData.diseaseRecoveryLimit === 0) {
                            showToast("Access limit reached! Upgrade to premium to continue.", "#f44336");
                        } else {
                            const diseaseInfo = decodeURIComponent($(this).data('info'));
                            const diseaseLabel = $(this).closest('.card').find('.card-title').text();
                            const historyId = $(this).data('id');

                            $('#cureDiseaseName').text(diseaseLabel);
                            $('#cureDiseaseInfo').val(diseaseInfo);
                            $('#cureModal').data('history-id', historyId);
                            $('#cureModal').modal('show');
                        }
                    });

                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                }
            }
            );
        });

        $('.soil-btn').on('click', function () {
            checkAuth().then(result => {
                if (result.Auth) {
                    $.ajax({
                        url: `${config.backendUrl}/api/auth/retrieve-user-data`,
                        method: 'GET',
                        xhrFields: {
                            withCredentials: true
                        }
                    }).done(userData => {
                        if (userData.soilRecoveryLimit === 0) {
                            showToast("Access limit reached! Upgrade to premium to continue.", "#f44336");
                        } else {

                            const diseaseLabel = $(this).closest('.card').find('.card-title').text().trim();
                            const selectedCrop = (diseaseLabel.split(/\s[-–—]\s/)[0] || diseaseLabel).trim();
                            $('#soilCureDiseaseName').text(diseaseLabel);
                            $('#soil-crop').val(selectedCrop);
                            $('#soilSelectedCropHeading').text(selectedCrop || 'Selected crop');
                            updateSoilAnalysisIntro();
                            $('#soilModal').modal('show');
                        }
                    });
                } else {
                    $("body").css("overflow", "hidden");
                    $("#popup-container").attr("style", "display: flex !important;");
                }
            }
            );
        });
    }

    $('#submitReport').on('click', submitReportForm);

    $('#curePercentage').on('input', function () {
        const cleanValue = $(this).val().replace(/[^0-9]/g, '');
        $(this).val(cleanValue);

        const percentage = parseInt(cleanValue);

        if (isNaN(percentage) || percentage < 0 || percentage > 100) {
            $('#curePercentage').val('');
            $('#whatWentWrong').hide();
        } else if (percentage < 100) {
            $('#whatWentWrong').show();
            $('#cureButton').text('Continue Treatment').show();
        } else {
            $('#whatWentWrong').hide();
            $('#cureButton').text('Get Tips').show();
        }
    });

    $('.close').on('click', function () {
        $("body").css("overflow", "auto");
    })

    $('#cureButton').on('click', function () {
        const curePercentage = $('#curePercentage').val();
        const cureLevel = $('#cureLevel').val();
        const cureIssueType = $('#cureIssueType').val();
        const diseaseInfo = $('#cureDiseaseInfo').val();
        const diseaseName = $('#cureDiseaseName').text();

        $.ajax({
            url: `${config.backendUrl}/api/auth/retrieve-user-data`,
            method: 'GET',
            xhrFields: {
                withCredentials: true
            }
        }).done(userData => {
            if (userData.diseaseRecoveryLimit === 0) {
                showToast("Access limit reached! Upgrade to premium to continue.", "#f44336");
            } else {


                $('.invalid-feedback').hide();

                let hasError = false;

                if (!curePercentage && !cureLevel) {
                    $('#curePercentageContainer').addClass('is-invalid');
                    $('#cureLevelContainer').addClass('is-invalid');
                    $('#curePercentageContainer .invalid-feedback').show();
                    $('#cureLevelContainer .invalid-feedback').show();
                    hasError = true;
                }

                if (curePercentage == 100 && !cureIssueType || cureLevel == 'fully-cure' && !cureIssueType) {
                    hasError = false;
                } else if (!cureIssueType) {
                    $('#whatWentWrong').addClass('is-invalid');
                    $('#whatWentWrong .invalid-feedback').show();
                    hasError = true;
                }

                if (hasError) {
                    return;
                }

                $('#cureButton').prop('disabled', true).text('Processing...');
                $('#toggleCureLevelContainer').hide();
                $('#toggleCurePercentageContainer').hide();

                const cureData = {
                    curePercentage: curePercentage || null,
                    cureLevel: cureLevel || null,
                    cureIssueType: cureIssueType,
                    diseaseName,
                    diseaseInfo,
                    crop: String(diseaseName || '').split(/\\s*[-–:]\\s*/)[0] || 'not specified'
                };

                // Reuse the browser's granted location permission for Cure; if denied/unavailable,
                // continue without coordinates. Never infer location from IP address.
                const requestCureLocation = () => new Promise(resolve => {
                    if (!navigator.geolocation) return resolve();
                    navigator.geolocation.getCurrentPosition(
                        position => {
                            cureData.latitude = position.coords.latitude;
                            cureData.longitude = position.coords.longitude;
                            resolve();
                        },
                        () => resolve(),
                        { enableHighAccuracy: false, timeout: 7000, maximumAge: 15 * 60 * 1000 }
                    );
                });

                requestCureLocation().then(() => fetch(`${config.backendUrl || window.location.origin}/api/cure`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify(cureData)
                })).then(async response => {
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok || data.ai_generated === false || !data.generated_text) {
                        throw new Error(data.message || 'Gemini could not generate cure guidance.');
                    }
                    return data;
                })

                    .then(data => {

                        $.ajax({
                            url: `${config.backendUrl}/api/auth/update-cure-limit`,
                            method: 'GET',
                            xhrFields: { withCredentials: true },
                            success: function () {
                                $('#cureModal').modal('hide');
                                $('#cureResultContent').html(`<div class="cure-result">${data.generated_text}</div>`);
                                $('#cureResultModal').modal('show');
                                $("body").css("overflow", "hidden");

                                if (curePercentage == 100 || cureLevel == "fully-cure") {
                                    $("#keepTrackButton").text('Complete Cure')
                                }

                                $('#keepTrackButton').on('click', function () {

                                    if (userData.activePlan === "free") {
                                        showToast("Cure tracking isn't available on the free plan. Upgrade to continue!", "#f44336");
                                    } else {
                                        const historyId = $('#cureModal').data('history-id');

                                        const trackcureData = {
                                            curePercentage: curePercentage || null,
                                            cureLevel: cureLevel || null,
                                            generated_text: data.generated_text,
                                            historyId: historyId
                                        }

                                        fetch(`${config.backendUrl}/api/auth/track-cure`, {
                                            method: 'POST',
                                            headers: {
                                                'Content-Type': 'application/json'
                                            },
                                            body: JSON.stringify(trackcureData)
                                        }).then(response => response.json())
                                            .then(data => {
                                                showToast("Treatment tracking started!", "#4caf50");
                                                $('#cureResultModal').modal('hide');
                                                $("body").css("overflow", "auto");
                                                fetchUserHistory();
                                            })
                                    }
                                });
                            }, error: function () {
                                showToast("Internal server error", "#f44336");
                            }
                        });
                    })
                    .catch(error => {
                        showToast("Internal server error", "#f44336");
                    })
                    .finally(() => {
                        $('#cureButton').prop('disabled', false).text('Continue Treatment');
                        $('#toggleCureLevelContainer').show();
                        $('#toggleCurePercentageContainer').show();

                    });
            }
        })
    });

    $('#toggleCureLevel').on('click', function () {
        $('#curePercentage').val('');
        $('#cureIssueType').val('');
        $('#cureButton').hide();
        $('#curePercentageContainer').hide();
        $('#cureLevelContainer').show();
        $('#whatWentWrong').hide();
        $('.invalid-feedback').hide();
    });

    $('#toggleCurePercentage').on('click', function () {
        $('#cureLevel').val('');
        $('#cureIssueType').val('');
        $('#cureLevelContainer').hide();
        $('#cureButton').hide();
        $('#curePercentageContainer').show();
        $('#whatWentWrong').hide();
        $('.invalid-feedback').hide();
    });

    $('#cureLevel').on('change', function () {
        const selectedLevel = $(this).val();

        if (selectedLevel === 'low' || selectedLevel === 'moderate' || selectedLevel === 'high') {
            $('#whatWentWrong').show();
            $('#cureButton').text('Continue Treatment').show();
        } else if (selectedLevel === 'fully-cure') {
            $('#whatWentWrong').hide();
            $('#cureButton').text('Get Tips').show();
        } else {
            $('#whatWentWrong').hide();
            $('#cureButton').hide();
        }
    });

    function updateSoilAnalysisIntro() {
        const disease = ($('#soilCureDiseaseName').text() || '').trim();
        const crop = ($('#soil-crop').val() || '').trim();
        const soil = ($('#soil-type option:selected').text() || '').trim();
        const cropText = crop ? ` for ${crop}` : ' for the selected crop';
        const soilText = soil && soil !== 'Choose your soil type' ? ` using ${soil}` : '';
        $('#soilAnalysisIntro').text(
            `Review ${crop || 'the selected crop'} soil conditions${soilText}.` +
            (disease ? ` Recommendations will also consider the selected diagnosis (${disease}). ` : ' ') +
            'Enable local weather to use your location and current conditions. This is guidance, not a laboratory soil test.'
        );
    }

    $('#soil-type, #soil-region').on('change input', updateSoilAnalysisIntro);

    let soilCoordinates = null;
    $('#use-soil-weather').on('change', async function () {
        const enabled = $(this).is(':checked');
        if (!enabled) {
            soilCoordinates = null;
            $('#soil-region').val('');
            updateSoilAnalysisIntro();
            return;
        }
        if (!navigator.geolocation) {
            $(this).prop('checked', false);
            showToast('Location is unavailable in this browser. You can enter your region manually.', '#b7791f');
            return;
        }
        try {
            const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000
            }));
            soilCoordinates = `${position.coords.latitude},${position.coords.longitude}`;
            const place = await $.ajax({
                url: `${config.backendUrl || window.location.origin}/api/soil-location`,
                method: 'POST', contentType: 'application/json', dataType: 'json',
                data: JSON.stringify({ location: soilCoordinates })
            });
            if (place.region) $('#soil-region').val(place.region);
            updateSoilAnalysisIntro();
        } catch (error) {
            // Browser geolocation succeeded if coordinates were captured. A reverse-
            // geocoding/provider failure should not silently disable the user's choice.
            if (!soilCoordinates) {
                $('#use-soil-weather').prop('checked', false);
                showToast('Location permission was not granted or timed out. Soil analysis can continue without local weather.', '#b7791f');
            } else {
                // Coordinates were captured successfully. Reverse-geocoding is optional
                // and must not block soil analysis or show a false location failure alert.
                console.warn('Soil location captured; optional region lookup was unavailable:', error?.statusText || error?.message || error);
                updateSoilAnalysisIntro();
            }
        }
    });

    function payloadLocation() { return soilCoordinates; }

    $('#soilForm').on('submit', async function (e) {
        e.preventDefault();
        const button = $('#analyzeSoilButton');
        const soilType = ($('#soil-type').val() || '').trim();
        if (!soilType) {
            $('#soil-type').addClass('is-invalid').trigger('focus');
            return;
        }
        $('#soil-type').removeClass('is-invalid');

        const phInput = $('#soil-ph');
        const phRaw = String(phInput.val() ?? '').trim();
        if (phRaw !== '') {
            const phValue = Number(phRaw);
            if (!Number.isFinite(phValue) || phValue < 0 || phValue > 14) {
                phInput.addClass('is-invalid').trigger('focus');
                showToast('Soil pH must be a number between 0 and 14.', '#f44336');
                return;
            }
            phInput.removeClass('is-invalid');
        } else {
            phInput.removeClass('is-invalid');
        }

        try {
            const userData = await $.ajax({
                url: `${config.backendUrl}/api/auth/retrieve-user-data`,
                method: 'GET',
                xhrFields: { withCredentials: true }
            });
            if (userData.soilRecoveryLimit === 0) {
                showToast('Soil analysis limit reached. Upgrade your plan to continue.', '#f44336');
                return;
            }

            button.prop('disabled', true).text('Analyzing...');
            const diseaseInfo = decodeURIComponent($('.soil-btn').data('info') || '');
            const diseaseLabel = ($('#soilCureDiseaseName').text() || $('.card-title').text() || '').trim();
            const payload = {
                soil_type: soilType,
                water_retention: $('#water-retention').val(),
                soil_strength: $('#soil-strength').val(),
                organic_matter: $('#organic-matter').val(),
                fertilizer_type: $('#fertilizer-type').val(),
                soil_ph: $('#soil-ph').val() || null,
                crop: ($('#soil-crop').val() || '').trim(),
                region: ($('#soil-region').val() || '').trim(),
                diseaseLabel,
                diseaseInfo,
                use_weather: $('#use-soil-weather').is(':checked'),
                location: payloadLocation()
            };

            if (payload.use_weather && !payload.location && navigator.geolocation) {
                try {
                    const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
                        enableHighAccuracy: false, timeout: 7000, maximumAge: 10 * 60 * 1000
                    }));
                    payload.location = `${position.coords.latitude},${position.coords.longitude}`;
                } catch (_) {
                    // Permission denied or unavailable: continue without weather.
                    payload.location = null;
                }
            }

            const response = await $.ajax({
                url: `${config.backendUrl || window.location.origin}/api/analyze-soil`,
                type: 'POST',
                contentType: 'application/json',
                data: JSON.stringify(payload),
                dataType: 'json'
            });

            try {
                await $.ajax({
                    url: `${config.backendUrl}/api/auth/update-soil-limit`,
                    method: 'GET',
                    xhrFields: { withCredentials: true }
                });
            } catch (limitError) {
                console.warn('Could not update soil analysis usage:', limitError);
            }

            $('#soilModal').modal('hide');
            $('#soilAnalysisResultModal').modal('show');
            $('#predictedSoilType').text(response.class_label || soilType);
            $('#carouselImages').empty();
            $('#imageCarousel').hide();
            $('#soilAnalysisResultContent').html(response.generated_text || '<p>Soil guidance is unavailable right now. Please try again.</p>');
        } catch (xhr) {
            const message = xhr?.responseJSON?.message || 'Soil analysis could not be completed. Please try again.';
            showToast(message, '#f44336');
        } finally {
            button.prop('disabled', false).text('Analyze soil');
        }
    });

    $('#soilModal').on('hidden.bs.modal', function () {
        $('#analyzeSoilButton').prop('disabled', false).text('Analyze soil');
        $('#soilForm')[0].reset();
        soilCoordinates = null;
        $('#soil-region').val('');
        $('#soil-crop').val('');
        $('#soilSelectedCropHeading').text('Selected crop');
        $('#soil-type').removeClass('is-invalid');
        updateSoilAnalysisIntro();
    });

    document.querySelector('.close-button').addEventListener('click', function () {
        document.getElementById('soil-popup-container').style.display = 'none';
    });



    function showToast(message, color) {
        Toastify({
            text: message,
            offset: { y: "5rem" },
            duration: 2500,
            close: true,
            gravity: "top",
            position: "right",
            style: { background: color }
        }).showToast();
    }

    fetchUserHistory();

});
