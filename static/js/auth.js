// Shared navigation authentication. Clear stale UI before resolving the current session.
$(document).ready(function () {
  const cfg = window.config;
  if (!cfg || !cfg.backendUrl) {
    console.error('PlantWellness configuration failed to load.');
    return;
  }

  function clearUserUI() {
    // Do not request a default image path that may not exist in this project.
    $('#profile-pic-preview, #dashboard-profile-pic, #community-profile-pic, .user-profile-picture')
      .removeAttr('src').attr('alt', 'Profile picture');
    $('#user-dropdown, #community-profile-container').hide();
    $('#more-dropdown').show();
    $('.authLink').show();
    $('.moreLink').hide();
    // Remove only authentication/profile cache keys; leave unrelated app settings intact.
    ['user', 'userData', 'user_data', 'profilePicture', 'profile_picture', 'isAdmin', 'role', 'token', 'authToken']
      .forEach(key => { try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch (_) {} });
  }

  function showUserUI() {
    $('.authLink').hide();
    $('.moreLink').show();
    $('#more-dropdown').hide();
    $('#user-dropdown').show();
    $('#community-profile-container').show();
  }

  async function retrieveUserData() {
    try {
      const data = await $.ajax({
        url: `${cfg.backendUrl}/api/auth/retrieve-user-data`,
        method: 'GET', xhrFields: { withCredentials: true }, cache: false
      });
      if (!data || !data.success) { clearUserUI(); return false; }
      const profilePicUrl = cfg.assetUrl(data.profilePicture);
      if (profilePicUrl) {
        $('#profile-pic-preview, #dashboard-profile-pic, #community-profile-pic, .user-profile-picture').attr('src', profilePicUrl);
      }
      return true;
    } catch (_) {
      clearUserUI();
      return false;
    }
  }

  async function checkAuth() {
    clearUserUI();
    try {
      const response = await $.ajax({
        url: `${cfg.backendUrl}/api/auth/check`, method: 'GET',
        xhrFields: { withCredentials: true }, cache: false
      });
      if (response && response.isAuthenticated) {
        showUserUI();
        const loaded = await retrieveUserData();
        if (!loaded) clearUserUI();
      } else clearUserUI();
    } catch (_) { clearUserUI(); }
  }

  checkAuth();

  $('#logout').off('click.plantwellnessAuth').on('click.plantwellnessAuth', async function (event) {
    event.preventDefault();
    clearUserUI();
    try {
      await $.ajax({
        url: `${cfg.backendUrl}/api/auth/logout`, method: 'GET',
        xhrFields: { withCredentials: true }, cache: false
      });
    } catch (error) {
      // Local UI is cleared even if the logout request fails; server-side protected routes
      // still verify the cookie and reject expired/invalid sessions.
      console.warn('Logout request did not complete:', error && error.status);
    } finally {
      window.location.replace('/');
    }
  });
});
