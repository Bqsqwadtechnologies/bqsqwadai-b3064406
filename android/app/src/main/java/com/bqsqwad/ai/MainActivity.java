package com.bqsqwad.ai;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The native Device Action Engine plugin must be registered before the
        // WebView loads, so the web layer detects the native environment on its
        // very first capability check.
        registerPlugin(BQDeviceActionsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
