package org.mexicanland.launcherbuilder;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

/**
 * Add-ons de Minecraft Bedrock (.mcpack / .mcaddon / .mcworld) abiertos o compartidos con la app:
 * se copian a la caché y se le pasan a Minecraft con un Intent VIEW, que es como el juego los importa.
 */
public class MainActivity extends BridgeActivity {
    private static final String MINECRAFT = "com.mojang.minecraftpe";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        pasarAMinecraft(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        pasarAMinecraft(intent);
    }

    private void pasarAMinecraft(Intent in) {
        if (in == null) return;
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(in.getAction())) uri = in.getData();
        else if (Intent.ACTION_SEND.equals(in.getAction())) uri = in.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) return;
        String nombre = nombreDe(uri);
        // Solo una vez por Intent (al girar la pantalla onCreate se repite con el mismo Intent).
        boolean abrir = Intent.ACTION_VIEW.equals(in.getAction());
        in.setAction(Intent.ACTION_MAIN);
        if (!esDeMinecraft(nombre)) {
            // «Abrir con» un .zip u otro archivo genérico: se avisa en vez de no hacer nada. Compartir otra cosa abre la app sin aviso.
            if (abrir) Toast.makeText(this, R.string.minecraft_no_es_addon, Toast.LENGTH_LONG).show();
            return;
        }
        Toast.makeText(this, R.string.minecraft_pasando, Toast.LENGTH_SHORT).show();
        final Uri origen = uri;
        new Thread(() -> {
            try {
                File dir = new File(getCacheDir(), "minecraft");
                dir.mkdirs();
                File copia = new File(dir, nombre);
                try (InputStream is = getContentResolver().openInputStream(origen); OutputStream os = new FileOutputStream(copia)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
                }
                Uri paraMinecraft = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", copia);
                runOnUiThread(() -> abrirEnMinecraft(paraMinecraft));
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, R.string.minecraft_error_archivo, Toast.LENGTH_LONG).show());
            }
        }).start();
    }

    private void abrirEnMinecraft(Uri uri) {
        Intent ver = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/octet-stream")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(new Intent(ver).setPackage(MINECRAFT));
        } catch (ActivityNotFoundException sinMinecraft) {
            Toast.makeText(this, R.string.minecraft_no_instalado, Toast.LENGTH_LONG).show();
            try {
                startActivity(Intent.createChooser(ver, null));
            } catch (ActivityNotFoundException ignorado) {
                // Nadie más puede abrirlo: basta con el aviso.
            }
        }
    }

    private static boolean esDeMinecraft(String nombre) {
        if (nombre == null) return false;
        String n = nombre.toLowerCase(Locale.ROOT);
        return n.endsWith(".mcpack") || n.endsWith(".mcaddon") || n.endsWith(".mcworld");
    }

    /** Nombre visible del archivo (sin carpetas), para conservar la extensión que Minecraft necesita. */
    private String nombreDe(Uri uri) {
        String nombre = null;
        if ("content".equals(uri.getScheme())) {
            try (Cursor c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) nombre = c.getString(0);
            } catch (Exception ignorado) {
                // Algunos proveedores no dan el nombre: se usa la ruta.
            }
        }
        if (nombre == null) nombre = uri.getLastPathSegment();
        if (nombre == null) return null;
        nombre = nombre.substring(Math.max(nombre.lastIndexOf('/'), nombre.lastIndexOf('\\')) + 1);
        return nombre.isEmpty() || nombre.startsWith(".") ? null : nombre;
    }
}
