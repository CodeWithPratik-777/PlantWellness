$(document).ready(function () {

    function fetchCountryAndNews() {
        $.ajax({
            url: 'https://ip-api.com/json/?fields=status,message,countryCode',
            method: 'GET',
            dataType: 'json',
            success: function(locationData) {
                const countryCode = locationData.countryCode;
                
                if (countryCode) {
                    loadNews(countryCode);
                } else {
                    $('#news-container').text('Unable to determine location.');
                }
            },
            error: function(jqXHR) {
                $('#news-container').text('Failed to determine location.');
            }
        });
    }

    function loadNews(countryCode) {
        $('#loading').show();

        const url = `/api/news?country=${encodeURIComponent(countryCode || 'US')}`;

        $.ajax({
            type: 'GET',
            url: url,
            dataType: 'json',
            success: function (data) {
                if (data.articles && data.articles.length > 0) {
                    data.articles.forEach(article => {
                        if (article.title !== "[Removed]" || article.description !== "[Removed]") {
                            const imageUrl = article.image || '../static/images/Image-Not-Avaliable.jpg'; 
                            const newsItem = `
                                <div class="card mb-4">
                                    <img src="${imageUrl}" class="card-img-top" alt="${article.title}">
                                    <div class="card-body">
                                        <h5 class="card-title">
                                            <a href="${article.url}" target="_blank" class="news-title">${article.title}</a>
                                        </h5>
                                        <p class="card-text news-description">${article.description || 'No description available.'}</p>
                                    </div>
                                </div>`;
                            $('#news-container').append(newsItem);
                        }
                    });
                } else {
                    $('#news-container').text('No news articles found.');
                }
            },
            complete: function () {
                $('#loading').hide();
            },
            error: function () {
                $('#loading').hide();
                $('#news-container').text('Failed to load news.');
            }
        });
    }

    fetchCountryAndNews();
});
