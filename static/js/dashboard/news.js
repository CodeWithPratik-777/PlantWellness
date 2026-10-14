$(document).ready(function () {
    let requestInFlight = false;
    const fallbackCountry = 'IN';

    function countryFromLocation() {
        return new Promise(resolve => {
            if (!navigator.geolocation) return resolve(fallbackCountry);
            navigator.geolocation.getCurrentPosition(async position => {
                try {
                    const { latitude, longitude } = position.coords;
                    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&zoom=3`, { headers: { 'Accept': 'application/json' } });
                    if (!response.ok) return resolve(fallbackCountry);
                    const data = await response.json();
                    const code = data && data.address && data.address.country_code;
                    resolve(code ? String(code).toUpperCase() : fallbackCountry);
                } catch (_) { resolve(fallbackCountry); }
            }, () => resolve(fallbackCountry), { timeout: 5000, maximumAge: 15 * 60 * 1000, enableHighAccuracy: false });
        });
    }

    function escapeHTML(value) {
        return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    async function loadNews(countryCode) {
        if (requestInFlight) return;
        requestInFlight = true;
        $('#content').css('height', '100vh');
        $('#loading').show();
        $('#news-container').empty();
        try {
            const response = await fetch(`/api/news?country=${encodeURIComponent(countryCode || fallbackCountry)}`, { credentials: 'same-origin' });
            if (!response.ok) throw new Error(`News request failed (${response.status})`);
            const data = await response.json();
            const articles = (data.articles || []).filter(article => article && article.title && article.title !== '[Removed]' && article.description !== '[Removed]');
            if (!articles.length && data.message) {
                $('#news-container').html(`<div class="alert alert-warning" role="status">${escapeHTML(data.message)}</div>`);
                return;
            }
            for (const article of articles) {
                const imageUrl = article.image || '/static/images/Image-Not-Avaliable.jpg';
                const card = document.createElement('article');
                card.className = 'card mb-4 news-card';
                const image = document.createElement('img');
                image.className = 'card-img-top'; image.alt = article.title; image.loading = 'lazy'; image.src = imageUrl;
                const body = document.createElement('div'); body.className = 'card-body';
                const heading = document.createElement('h5'); heading.className = 'card-title';
                const link = document.createElement('a'); link.className = 'news-title'; link.textContent = article.title;
                if (article.url && /^https?:\/\//i.test(article.url)) { link.href = article.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
                const description = document.createElement('p'); description.className = 'card-text news-description'; description.textContent = article.description || '';
                heading.appendChild(link); body.append(heading, description); card.append(image, body); $('#news-container').append(card);
            }
        } catch (error) {
            console.warn('[Dashboard news]', error);
            $('#news-container').html('<div class="alert alert-warning" role="status">News is temporarily unavailable. Please try again later.</div>');
        } finally {
            requestInFlight = false;
            $('#content').css('height', 'auto');
            $('#loading').hide();
        }
    }

    countryFromLocation().then(loadNews);
});
