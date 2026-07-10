package com.getcapacitor.myapp;

import com.getcapacitor.BridgeActivity;
import com.flyanytime.plugins.StorageAccessPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(StorageAccessPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
