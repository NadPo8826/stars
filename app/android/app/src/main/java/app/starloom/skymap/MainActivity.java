package app.starloom.skymap;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(SkyWidget.class);
        super.onCreate(state);
    }
}
