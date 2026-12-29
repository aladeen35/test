package com.fullmark.game;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.google.android.gms.games.PlayGamesSdk;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FMBluetoothPlugin.class);
        registerPlugin(FMPlayGamesPlugin.class);
        super.onCreate(savedInstanceState);
        // Play Games Services v2: initialize once; sign-in then happens automatically and silently
        PlayGamesSdk.initialize(this);
    }
}
