package com.fullmark.game;

import android.app.Activity;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.tasks.Task;

/**
 * Google Play Games Services v2 bridge, exposed to the web layer as "AndroidPGS".
 * Sign-in in v2 is automatic at launch; nothing here forces the player to sign in.
 * Every call resolves quietly when the player is not signed in, so the game works fully without it.
 */
@CapacitorPlugin(name = "AndroidPGS")
public class FMPlayGamesPlugin extends Plugin {

    private static final int RC_UI = 9201;

    private interface AuthCallback { void done(boolean authenticated); }

    private void checkAuth(AuthCallback cb) {
        Activity a = getActivity();
        if (a == null) { cb.done(false); return; }
        a.runOnUiThread(() -> {
            try {
                PlayGames.getGamesSignInClient(a).isAuthenticated().addOnCompleteListener(t ->
                    cb.done(t.isSuccessful() && t.getResult() != null && t.getResult().isAuthenticated()));
            } catch (Exception e) {
                cb.done(false);
            }
        });
    }

    private void doSignIn(AuthCallback cb) {
        Activity a = getActivity();
        if (a == null) { cb.done(false); return; }
        a.runOnUiThread(() -> {
            try {
                Task<AuthenticationResult> t = PlayGames.getGamesSignInClient(a).signIn();
                t.addOnCompleteListener(r ->
                    cb.done(r.isSuccessful() && r.getResult() != null && r.getResult().isAuthenticated()));
            } catch (Exception e) {
                cb.done(false);
            }
        });
    }

    private static JSObject authResult(boolean ok) {
        JSObject r = new JSObject();
        r.put("authenticated", ok);
        return r;
    }

    @PluginMethod
    public void isAuthenticated(PluginCall call) {
        checkAuth(ok -> call.resolve(authResult(ok)));
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        checkAuth(ok -> {
            if (ok) { call.resolve(authResult(true)); return; }
            doSignIn(signed -> call.resolve(authResult(signed)));
        });
    }

    @PluginMethod
    public void submitScore(PluginCall call) {
        final String board = call.getString("leaderboardId");
        final Long score = call.getLong("score");
        if (board == null || score == null || score < 0) { call.resolve(); return; }
        checkAuth(ok -> {
            Activity a = getActivity();
            if (ok && a != null) {
                a.runOnUiThread(() -> {
                    try { PlayGames.getLeaderboardsClient(a).submitScore(board, score); } catch (Exception ignored) { }
                });
            }
            call.resolve(authResult(ok));
        });
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        final String id = call.getString("id");
        if (id == null || id.isEmpty()) { call.resolve(); return; }
        checkAuth(ok -> {
            Activity a = getActivity();
            if (ok && a != null) {
                a.runOnUiThread(() -> {
                    try { PlayGames.getAchievementsClient(a).unlock(id); } catch (Exception ignored) { }
                });
            }
            call.resolve(authResult(ok));
        });
    }

    /** Opens the leaderboard; signs in first when needed and opens it only on success. */
    @PluginMethod
    public void showLeaderboard(PluginCall call) {
        final String board = call.getString("leaderboardId");
        withSignIn(call, a -> {
            Task<Intent> t = board != null
                ? PlayGames.getLeaderboardsClient(a).getLeaderboardIntent(board)
                : PlayGames.getLeaderboardsClient(a).getAllLeaderboardsIntent();
            t.addOnSuccessListener(i -> a.startActivityForResult(i, RC_UI));
        });
    }

    /** Opens the achievements screen; signs in first when needed and opens it only on success. */
    @PluginMethod
    public void showAchievements(PluginCall call) {
        withSignIn(call, a ->
            PlayGames.getAchievementsClient(a).getAchievementsIntent()
                .addOnSuccessListener(i -> a.startActivityForResult(i, RC_UI)));
    }

    private interface UiAction { void run(Activity a); }

    private void withSignIn(PluginCall call, UiAction action) {
        checkAuth(ok -> {
            if (ok) { open(call, action); return; }
            doSignIn(signed -> {
                if (signed) open(call, action);
                else call.resolve(authResult(false));
            });
        });
    }

    private void open(PluginCall call, UiAction action) {
        Activity a = getActivity();
        if (a == null) { call.resolve(authResult(false)); return; }
        a.runOnUiThread(() -> {
            try { action.run(a); } catch (Exception ignored) { }
            call.resolve(authResult(true));
        });
    }
}
