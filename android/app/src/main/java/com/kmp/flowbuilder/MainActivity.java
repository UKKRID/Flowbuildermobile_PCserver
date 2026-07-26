package com.kmp.flowbuilder;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;

public class MainActivity extends Activity {
    private WebView webView;
    private LinearLayout loginScreen;
    private EditText inputIP, inputUsername, inputPassword;
    private Button btnLogin;
    private TextView tvStatus, tvOnlineStatus;
    private Spinner spinnerIPs;

    private static final String PREFS_NAME = "FlowBuilderPrefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_USERNAME = "username";
    private static final String KEY_PASSWORD = "password";
    private static final String KEY_LOGGED_IN = "logged_in";
    private static final String KEY_SAVED_IPS = "saved_ips";
    private static final String DEFAULT_IP = "100.67.129.107:8890";

    private Handler handler = new Handler();
    private Runnable checkConnectionRunnable;
    private boolean isChecking = false;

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
        tvOnlineStatus = findViewById(R.id.tvOnlineStatus);
        spinnerIPs = findViewById(R.id.spinnerIPs);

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

        // Load saved IPs
        loadSavedIPs();

        // Check if already logged in
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        boolean loggedIn = prefs.getBoolean(KEY_LOGGED_IN, false);

        if (loggedIn) {
            String serverUrl = prefs.getString(KEY_SERVER_URL, "http://" + DEFAULT_IP);
            showWebView(serverUrl);
        } else {
            showLoginScreen();
        }

        // Login button click
        btnLogin.setOnClickListener(v -> doLogin());

        // IP input change listener for auto-check
        inputIP.setOnFocusChangeListener((v, hasFocus) -> {
            if (!hasFocus && !inputIP.getText().toString().trim().isEmpty()) {
                checkServerConnection(inputIP.getText().toString().trim());
            }
        });

        // Spinner selection listener
        spinnerIPs.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                if (position > 0) {
                    String selectedIP = (String) spinnerIPs.getItemAtPosition(position);
                    inputIP.setText(selectedIP);
                    checkServerConnection(selectedIP);
                }
            }

            @Override
            public void onNothingSelected(android.widget.AdapterView<?> parent) {}
        });
    }

    private void showLoginScreen() {
        loginScreen.setVisibility(View.VISIBLE);
        webView.setVisibility(View.GONE);

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        inputIP.setText(prefs.getString(KEY_SERVER_URL, DEFAULT_IP).replace("http://", "").replace("https://", ""));
        inputUsername.setText(prefs.getString(KEY_USERNAME, ""));
        inputPassword.setText(prefs.getString(KEY_PASSWORD, ""));
        tvOnlineStatus.setVisibility(View.GONE);
    }

    private void showWebView(String url) {
        loginScreen.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(url);
    }

    private void loadSavedIPs() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        Set<String> savedIPs = prefs.getStringSet(KEY_SAVED_IPS, new HashSet<>());
        ArrayList<String> ipList = new ArrayList<>(savedIPs);
        ipList.add(0, "-- Select saved IP --");

        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, ipList);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerIPs.setAdapter(adapter);
    }

    private void saveIP(String ip) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        Set<String> savedIPs = new HashSet<>(prefs.getStringSet(KEY_SAVED_IPS, new HashSet<>()));
        savedIPs.add(ip);
        prefs.edit().putStringSet(KEY_SAVED_IPS, savedIPs).apply();
        loadSavedIPs();
    }

    private void checkServerConnection(String ip) {
        if (isChecking) return;
        isChecking = true;

        String url = ip.trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "http://" + url;
        }
        if (!url.contains(":")) {
            url = url + ":8890";
        }

        final String checkUrl = url;
        tvOnlineStatus.setVisibility(View.VISIBLE);
        tvOnlineStatus.setText("Checking...");
        tvOnlineStatus.setTextColor(Color.parseColor("#f59e0b"));

        new Thread(() -> {
            try {
                URL obj = new URL(checkUrl + "/api/status");
                HttpURLConnection conn = (HttpURLConnection) obj.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(3000);
                int responseCode = conn.getResponseCode();

                handler.post(() -> {
                    if (responseCode == 200) {
                        tvOnlineStatus.setText("Online");
                        tvOnlineStatus.setTextColor(Color.parseColor("#22c55e"));
                        tvOnlineStatus.setVisibility(View.VISIBLE);
                    } else {
                        tvOnlineStatus.setText("Offline (HTTP " + responseCode + ")");
                        tvOnlineStatus.setTextColor(Color.parseColor("#ef4444"));
                        tvOnlineStatus.setVisibility(View.VISIBLE);
                    }
                    isChecking = false;
                });
            } catch (Exception e) {
                handler.post(() -> {
                    tvOnlineStatus.setText("Offline");
                    tvOnlineStatus.setTextColor(Color.parseColor("#ef4444"));
                    tvOnlineStatus.setVisibility(View.VISIBLE);
                    isChecking = false;
                });
            }
        }).start();
    }

    private void doLogin() {
        String ip = inputIP.getText().toString().trim();
        String username = inputUsername.getText().toString().trim();
        String password = inputPassword.getText().toString().trim();

        if (ip.isEmpty()) {
            tvStatus.setText("Please enter server IP");
            tvStatus.setTextColor(Color.parseColor("#ef4444"));
            return;
        }

        if (username.isEmpty() || password.isEmpty()) {
            tvStatus.setText("Please enter username and password");
            tvStatus.setTextColor(Color.parseColor("#ef4444"));
            return;
        }

        if (!ip.startsWith("http://") && !ip.startsWith("https://")) {
            ip = "http://" + ip;
        }
        if (!ip.contains(":")) {
            ip = ip + ":8890";
        }

        // Save IP to list
        saveIP(ip.replace("http://", "").replace("https://", ""));

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_SERVER_URL, ip)
            .putString(KEY_USERNAME, username)
            .putString(KEY_PASSWORD, password)
            .putBoolean(KEY_LOGGED_IN, true)
            .apply();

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
            webView.setVisibility(View.GONE);
            loginScreen.setVisibility(View.VISIBLE);
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_LOGGED_IN, false).apply();
            loadSavedIPs();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (checkConnectionRunnable != null) {
            handler.removeCallbacks(checkConnectionRunnable);
        }
    }
}
