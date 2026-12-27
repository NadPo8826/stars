package app.starloom.skymap;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="SkyWidget")
public class SkyWidget extends Plugin {
    @PluginMethod public void publish(PluginCall call) {
        getContext().getSharedPreferences("sky",0).edit().putString("payload",call.getString("data")).apply();
        NightProvider.refresh(getContext());
        call.resolve();
    }
}
