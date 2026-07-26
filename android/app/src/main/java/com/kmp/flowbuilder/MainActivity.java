package com.kmp.flowbuilder;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private WebView webView;
    private LinearLayout loginScreen;
    private EditText inputIP, inputUsername, inputPassword;
    private Button btnLogin;
    private TextView tvStatus;

    private static final String PREFS_NAME = "FlowBuilderPrefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_USERNAME = "username";
    private static final String KEY_PASSWORD = "password";
    private static final String KEY_LOGGED_IN = "logged_in";
    private static final String DEFAULT_IP = "100.66.197.93:8890";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN);

        setContentView(R.layout.activity_main);

        // Initialize views
        loginScreen = findViewById(R.id.loginScreen);
        webView = findViewById(R.id.webView);
        inputIP = findViewById(R.id.inputIP);
        inputUsername = findViewById(R.id.inputUsername);
        inputPassword = findViewById(R.id.inputPassword);
        btnLogin = findViewById(R.id.btnLogin);
        tvStatus = findViewById(R.id.tvStatus);

        // Setup WebView
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setBlockNetworkImage(false);
        settings.setDatabaseEnabled(true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                view.loadUrl(url);
                return true;
            }
        });

        hideSystemUI();

        // Check if already logged in
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean loggedIn = prefs.getBoolean(KEY_LOGGED_IN, false);

        if (loggedIn) {
            // Load directly to WebView
            String serverUrl = prefs.getString(KEY_SERVER_URL, "http://" + DEFAULT_IP);
            showWebView(serverUrl);
        } else {
            // Show login screen
            showLoginScreen();
        }

        // Login button click
        btnLogin.setOnClickListener(v -> doLogin());
    }

    private void showLoginScreen() {
        loginScreen.setVisibility(View.VISIBLE);
        webView.setVisibility(View.GONE);

        // Load saved values
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        inputIP.setText(prefs.getString(KEY_SERVER_URL, DEFAULT_IP).replace("http://", "").replace("https://", ""));
        inputUsername.setText(prefs.getString(KEY_USERNAME, ""));
        inputPassword.setText(prefs.getString(KEY_PASSWORD, ""));
    }

    private void showWebView(String url) {
        loginScreen.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(url);
    }

    private void doLogin() {
        String ip = inputIP.getText().toString().trim();
        String username = inputUsername.getText().toString().trim();
        String password = inputPassword.getText().toString().trim();

        if (ip.isEmpty()) {
            tvStatus.setText("Please enter server IP");
            return;
        }

        if (username.isEmpty() || password.isEmpty()) {
            tvStatus.setText("Please enter username and password");
            return;
        }

        // Add http:// if not present
        if (!ip.startsWith("http://") && !ip.startsWith("https://")) {
            ip = "http://" + ip;
        }

        // Add port 8890 if not present
        if (!ip.contains(":")) {
            ip = ip + ":8890";
        }

        tvStatus.setText("Connecting...");
        tvStatus.setTextColor(Color.parseColor("#f59e0b"));

        // Save to SharedPreferences
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        editor.putString(KEY_SERVER_URL, ip);
        editor.putString(KEY_USERNAME, username);
        editor.putString(KEY_PASSWORD, password);
        editor.putBoolean(KEY_LOGGED_IN, true);
        editor.apply();

        // Load WebView with the IP
        showWebView(ip);
    }

    private void hideSystemUI() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUI();
    }

    @Override
    public void onBackPressed() {
        if (webView.getVisibility() == View.VISIBLE && webView.canGoBack()) {
            webView.goBack();
        } else if (webView.getVisibility() == View.VISIBLE) {
            // Show login screen when pressing back from WebView
            webView.setVisibility(View.GONE);
            loginScreen.setVisibility(View.VISIBLE);
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_LOGGED_IN, false).apply();
        } else {
            super.onBackPressed();
        }
    }
}
