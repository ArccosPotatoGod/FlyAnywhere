package com.flyanytime.plugins;

import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "StorageAccess")
public class StorageAccessPlugin extends Plugin {

    @PluginMethod
    public void openFolderPicker(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION
                    | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                    | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            );
            try {
                Uri initialUri = DocumentsContract.buildDocumentUri(
                    "com.android.externalstorage.documents",
                    "primary:Documents"
                );
                intent.putExtra("android.provider.extra.INITIAL_URI", initialUri);
            } catch (Exception ignored) {}
            startActivityForResult(call, intent, "folderPickerResult");
        } catch (Exception e) {
            call.reject("Failed to open folder picker: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void folderPickerResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null) {
            Uri uri = result.getData().getData();
            if (uri != null) {
                try {
                    getContext().getContentResolver().takePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    );
                } catch (Exception ignored) {}

                JSObject ret = new JSObject();
                ret.put("uri", uri.toString());
                call.resolve(ret);
                return;
            }
        }
        call.reject("User cancelled folder selection");
    }

    @PluginMethod
    public void readFileFromTree(PluginCall call) {
        try {
            String treeUriStr = call.getString("treeUri");
            if (treeUriStr == null) { call.reject("treeUri is required"); return; }
            String path = call.getString("path");
            if (path == null) { call.reject("path is required"); return; }

            Uri treeUri = Uri.parse(treeUriStr);
            DocumentFile treeDoc = DocumentFile.fromTreeUri(getContext(), treeUri);
            if (treeDoc == null) { call.reject("Invalid tree URI"); return; }

            String[] segments = path.split("/");
            DocumentFile current = treeDoc;
            for (String seg : segments) {
                if (seg.isEmpty()) continue;
                current = current.findFile(seg);
                if (current == null) break;
            }

            if (current == null || !current.isFile()) {
                call.reject("File not found: " + path);
                return;
            }

            BufferedReader reader = new BufferedReader(
                new InputStreamReader(
                    getContext().getContentResolver().openInputStream(current.getUri()),
                    StandardCharsets.UTF_8
                )
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append("\n");
            }
            reader.close();
            String content = sb.length() > 0 ? sb.substring(0, sb.length() - 1) : "";

            JSObject ret = new JSObject();
            ret.put("data", content);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("readFileFromTree failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void writeFileToTree(PluginCall call) {
        try {
            String treeUriStr = call.getString("treeUri");
            if (treeUriStr == null) { call.reject("treeUri is required"); return; }
            String path = call.getString("path");
            if (path == null) { call.reject("path is required"); return; }
            String data = call.getString("data");
            if (data == null) { call.reject("data is required"); return; }

            Uri treeUri = Uri.parse(treeUriStr);
            DocumentFile treeDoc = DocumentFile.fromTreeUri(getContext(), treeUri);
            if (treeDoc == null) { call.reject("Invalid tree URI"); return; }

            String[] segments = path.split("/");
            String fileName = segments[segments.length - 1];

            for (int i = 0; i < segments.length - 1; i++) {
                String seg = segments[i];
                if (seg.isEmpty()) continue;
                DocumentFile existing = treeDoc.findFile(seg);
                if (existing != null && existing.isDirectory()) {
                    treeDoc = existing;
                } else {
                    DocumentFile created = treeDoc.createDirectory(seg);
                    if (created == null) { call.reject("Failed to create directory: " + seg); return; }
                    treeDoc = created;
                }
            }

            DocumentFile existingFile = treeDoc.findFile(fileName);
            if (existingFile != null && existingFile.isFile()) {
                existingFile.delete();
            }

            String mimeType = fileName.endsWith(".json") ? "application/json" : "application/octet-stream";
            DocumentFile newFile = treeDoc.createFile(mimeType, fileName);
            if (newFile == null) { call.reject("Failed to create file: " + fileName); return; }

            java.io.OutputStream out = getContext().getContentResolver().openOutputStream(newFile.getUri());
            if (out == null) { call.reject("Failed to open output stream"); return; }
            out.write(data.getBytes(StandardCharsets.UTF_8));
            out.close();

            call.resolve();
        } catch (Exception e) {
            call.reject("writeFileToTree failed: " + e.getMessage(), e);
        }
    }
}
