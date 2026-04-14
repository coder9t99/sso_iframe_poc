module.exports = (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Silent SSO Check</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
    .container { max-width: 100%; }
    h2 { margin-bottom: 15px; color: #333; }
    .status { padding: 15px; border-radius: 4px; margin: 10px 0; }
    .loading { background: #fff3cd; color: #856404; }
    .success { background: #d4edda; color: #155724; }
    .error { background: #f8d7da; color: #721c24; }
    pre { background: #f5f5f5; padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 12px; margin-top: 10px; white-space: pre-wrap; word-wrap: break-word; }
  </style>
</head>
<body>
  <div class="container">
    <h2>Silent SSO Check</h2>
    <div id="status" class="status loading">Checking authentication with IDP...</div>
    <div id="userInfo"></div>
  </div>

  <script>
    fetch('https://idp.local/session/check', {
      method: 'GET',
      credentials: 'include'
    })
    .then(res => res.json())
    .then(data => {
      const statusEl = document.getElementById('status');
      const userInfoEl = document.getElementById('userInfo');

      if (data.success) {
        statusEl.className = 'status success';
        const successMsg = document.createElement('div');
        successMsg.textContent = 'Silent SSO Successful! IDP session cookie was recognized and user info retrieved.';
        statusEl.appendChild(successMsg);

        const pre = document.createElement('pre');
        pre.textContent = 'User Info:\\n' + JSON.stringify(data.user, null, 2);
        userInfoEl.appendChild(pre);

        window.parent.postMessage({
          type: 'sso_success',
          user: data.user
        }, 'https://app.local');
      } else {
        statusEl.className = 'status error';
        const errorMsg = document.createElement('div');
        errorMsg.textContent = 'Silent SSO Failed: ' + (data.error || 'Unknown error');
        statusEl.appendChild(errorMsg);

        if (data.details) {
          const pre = document.createElement('pre');
          pre.textContent = JSON.stringify(data.details, null, 2);
          userInfoEl.appendChild(pre);
        }

        window.parent.postMessage({
          type: 'sso_error',
          error: data.error
        }, 'https://app.local');
      }
    })
    .catch(err => {
      const statusEl = document.getElementById('status');
      statusEl.className = 'status error';
      const errorMsg = document.createElement('div');
      errorMsg.textContent = 'Request Failed: ' + err.message;
      statusEl.appendChild(errorMsg);

      window.parent.postMessage({
        type: 'sso_error',
        error: err.message
      }, 'https://app.local');
    });
  </script>
</body>
</html>
  `);
};
