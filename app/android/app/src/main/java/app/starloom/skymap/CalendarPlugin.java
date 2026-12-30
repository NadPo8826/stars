package app.starloom.skymap;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens the phone's calendar app on a new event, filled in. The user saves it there, so no permission is needed. */
@CapacitorPlugin(name = "Calendar")
public class CalendarPlugin extends Plugin {
    @PluginMethod public void add(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, call.getString("title"))
            .putExtra(CalendarContract.Events.DESCRIPTION, call.getString("notes"))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, call.getDouble("start").longValue())
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, call.getDouble("end").longValue());
        boolean shown = true;
        try { getActivity().startActivity(intent); } catch (ActivityNotFoundException e) { shown = false; }
        call.resolve(new JSObject().put("shown", shown));
    }
}
