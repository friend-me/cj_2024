# Probe the two OJ login endpoints with fake credentials (PS 5.1 compatible).
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'

function Get-NoRedirect($uri, $session, $method, $body, $referer) {
  $req = [Net.HttpWebRequest]::Create($uri)
  $req.AllowAutoRedirect = $false
  $req.UserAgent = $UA
  if ($referer) { $req.Referer = $referer }
  $req.Headers.Add('Origin', ([Uri]$uri).GetLeftPart([UriPartial]::Authority))
  if ($session) { $req.CookieContainer = $session }
  if ($method -eq 'POST') {
    $req.Method = 'POST'
    $req.ContentType = 'application/x-www-form-urlencoded'
    $bytes = [Text.Encoding]::UTF8.GetBytes($body)
    $req.ContentLength = $bytes.Length
    $stream = $req.GetRequestStream()
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Close()
  }
  try {
    $resp = $req.GetResponse()
    return @{ status = [int]$resp.StatusCode; loc = $resp.Headers['Location']; setcookie = $resp.Headers['Set-Cookie']; body = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() }
  } catch [Net.WebException] {
    $resp = $_.Exception.Response
    if ($resp) {
      $reader = New-Object IO.StreamReader($resp.GetResponseStream())
      $txt = ''
      try { $txt = $reader.ReadToEnd() } catch {}
      return @{ status = [int]$resp.StatusCode; loc = $resp.Headers['Location']; setcookie = $resp.Headers['Set-Cookie']; body = $txt }
    }
    return @{ status = -1; loc = ''; setcookie = ''; body = '' }
  }
}

# --- oi-coding ---
$cc = New-Object Net.CookieContainer
$page = Get-NoRedirect 'https://www.oi-coding.cn/discuss' $cc 'GET' $null 'https://www.oi-coding.cn/'
Write-Output ('OIC page status=' + $page.status + ' setcookie=' + $page.setcookie)
$hidden = [regex]::Match($page.body, 'name="sid"\s+value="([^"]+)"')
$sidCookie = $cc.GetCookies('https://www.oi-coding.cn/') | Where-Object { $_.Name -eq 'sid' } | Select-Object -First 1
Write-Output ('OIC hidden sid in html: ' + $(if ($hidden.Success) { 'yes(' + $hidden.Groups[1].Value.Substring(0, 8) + '...)' } else { 'no' }) + ' / cookie sid: ' + $(if ($sidCookie) { 'yes' } else { 'no' }))
$post = Get-NoRedirect 'https://www.oi-coding.cn/login' $cc 'POST' 'uname=fakeuser_probe_42&password=fakepass_probe&tfa=authnChallenge' 'https://www.oi-coding.cn/discuss'
Write-Output ('OIC login status=' + $post.status + ' loc=' + $post.loc)
if ($post.status -eq 404) { Write-Output ('OIC body snippet: ' + $post.body.Substring(0, [Math]::Min(200, $post.body.Length))) }

# --- HexOJ ---
$cc2 = New-Object Net.CookieContainer
$post2 = Get-NoRedirect 'https://oj.hex-c.uk/login' $cc2 'POST' ('uname=fakeuser_probe_42&password=fakepass_probe&rememberme=on&tfa=&authnChallenge=&login_submit=' + [Uri]::EscapeDataString('登录')) 'https://oj.hex-c.uk/login'
Write-Output ('HEX login status=' + $post2.status + ' loc=' + $post2.loc + ' setcookie=' + $post2.setcookie)
if ($post2.status -eq 404) { Write-Output ('HEX body snippet: ' + $post2.body.Substring(0, [Math]::Min(200, $post2.body.Length))) }
