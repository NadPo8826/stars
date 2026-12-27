package app.starloom.skymap;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.*;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.widget.RemoteViews;
import org.json.*;

public class NightProvider extends AppWidgetProvider {
    static void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        new NightProvider().onUpdate(c, manager, manager.getAppWidgetIds(new ComponentName(c, NightProvider.class)));
    }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle opts) {
        onUpdate(c, m, new int[]{id});
    }
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        JSONObject entry = new JSONObject();
        String empty = "Starloom";
        boolean rtl = false;
        try {
            JSONObject payload = new JSONObject(c.getSharedPreferences("sky",0).getString("payload","{}"));
            empty = payload.optString("empty",empty);
            rtl = payload.optBoolean("rtl");
            JSONArray list = payload.getJSONArray("list");
            long now = System.currentTimeMillis();
            for(int i=0;i<list.length();i++) {
                JSONObject item = list.getJSONObject(i);
                if(item.getLong("start")<=now && now<item.getLong("end")) { entry=item;break; }
            }
        } catch(JSONException ignored) { }
        for(int id:ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.sky_widget);
            boolean wide = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)>=220;
            v.setTextViewText(R.id.widget_label, "✦ "+entry.optString("label","Starloom"));
            v.setTextViewText(R.id.widget_title,entry.optString("title",empty));
            v.setTextViewText(R.id.widget_detail,entry.optString("detail"));
            for(int text:new int[]{R.id.widget_label,R.id.widget_title,R.id.widget_detail})
                v.setInt(text,"setGravity",rtl?android.view.Gravity.RIGHT:android.view.Gravity.LEFT);
            String image=entry.optString("image");
            if(!image.isEmpty()){
                byte[] data = Base64.decode(image,Base64.DEFAULT);
                v.setImageViewBitmap(R.id.widget_image,BitmapFactory.decodeByteArray(data,0,data.length));
            } else v.setImageViewResource(R.id.widget_image,R.drawable.ic_stat_star);
            v.setViewVisibility(R.id.widget_image,wide?View.VISIBLE:View.GONE);
            Intent intent=new Intent(Intent.ACTION_VIEW,Uri.parse("starloom://sky?id="+Uri.encode(entry.optString("id"))),c,MainActivity.class);
            v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c,id,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
            m.updateAppWidget(id,v);
        }
    }
}
