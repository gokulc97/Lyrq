package com.lyrq.native

import android.content.Context
import android.graphics.Typeface
import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.common.assets.ReactFontManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Manages user-uploaded .ttf / .otf font files inside <filesDir>/Lyrq/Fonts
 * and registers them into both ReactFontManager (for React Native <Text>) and
 * KaraokeTextLayoutHelper (for native KaraokeLineView, Widget, Lockscreen, Notification, Overlay).
 */
class CustomFontStorageManager(private val context: Context) {

    private val fontsDir = File(context.filesDir, "Lyrq/Fonts").apply { mkdirs() }
    private val indexFile = File(fontsDir, "fonts_index.json")

    fun preloadAllIntoRuntime() {
        val arr = readIndexArray()
        val fontManager = ReactFontManager.getInstance()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val nativeName = obj.optString("nativeFontName")
            val filePath = obj.optString("filePath")
            if (nativeName.isBlank() || filePath.isBlank()) continue
            val file = File(filePath)
            if (!file.exists()) continue
            try {
                val tf = Typeface.createFromFile(file)
                registerEverywhere(fontManager, nativeName, tf)
            } catch (_: Exception) {
            }
        }
    }

    fun importFontFromUri(uri: Uri, requestedName: String): WritableMap {
        val originalName = queryDisplayName(uri)
        val ext = when {
            originalName?.endsWith(".otf", ignoreCase = true) == true -> "otf"
            else -> "ttf"
        }

        val now = System.currentTimeMillis()
        val id = "custom_$now"
        val destFile = File(fontsDir, "$id.$ext")

        context.contentResolver.openInputStream(uri)?.use { input ->
            destFile.outputStream().use { output ->
                input.copyTo(output)
            }
        } ?: throw IllegalStateException("Could not open selected font file")

        val typeface = try {
            Typeface.createFromFile(destFile)
        } catch (e: Exception) {
            destFile.delete()
            throw IllegalArgumentException("Invalid .ttf/.otf font file", e)
        }

        // Verify typeface is genuinely loaded (not empty)
        val cleanName = requestedName.trim().ifBlank {
            originalName?.replace(Regex("\\.(ttf|otf)$", RegexOption.IGNORE_CASE), "")
                ?.takeIf { it.isNotBlank() }
                ?: "Custom Font"
        }

        registerEverywhere(ReactFontManager.getInstance(), id, typeface)

        val arr = readIndexArray()
        val item = JSONObject().apply {
            put("id", id)
            put("name", cleanName)
            put("nativeFontName", id)
            put("filePath", destFile.absolutePath)
            put("extension", ext)
            put("addedAt", now)
        }
        arr.put(item)
        writeIndexArray(arr)

        return jsonToWritableMap(item)
    }

    fun listFonts(): WritableArray {
        val arr = readIndexArray()
        val out = Arguments.createArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val path = obj.optString("filePath")
            if (path.isNotBlank() && File(path).exists()) {
                out.pushMap(jsonToWritableMap(obj))
            }
        }
        return out
    }

    fun deleteFont(fontId: String): Boolean {
        val arr = readIndexArray()
        val next = JSONArray()
        var deleted = false
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") == fontId) {
                val path = obj.optString("filePath")
                if (path.isNotBlank()) {
                    try { File(path).delete() } catch (_: Exception) {}
                }
                KaraokeTextLayoutHelper.unregisterCustomTypeface(obj.optString("nativeFontName", fontId))
                deleted = true
            } else {
                next.put(obj)
            }
        }
        if (deleted) {
            writeIndexArray(next)
        }
        return deleted
    }

    private fun registerEverywhere(
        fontManager: ReactFontManager,
        nativeName: String,
        tf: Typeface
    ) {
        fontManager.setTypeface(nativeName, Typeface.NORMAL, tf)
        fontManager.setTypeface(nativeName, Typeface.BOLD, tf)
        fontManager.setTypeface(nativeName, Typeface.ITALIC, tf)
        fontManager.setTypeface(nativeName, Typeface.BOLD_ITALIC, tf)
        KaraokeTextLayoutHelper.registerCustomTypeface(nativeName, tf)
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && cursor.moveToFirst()) cursor.getString(idx) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun readIndexArray(): JSONArray {
        if (!indexFile.exists()) return JSONArray()
        return try {
            JSONArray(indexFile.readText(Charsets.UTF_8))
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun writeIndexArray(arr: JSONArray) {
        indexFile.writeText(arr.toString(), Charsets.UTF_8)
    }

    private fun jsonToWritableMap(obj: JSONObject): WritableMap {
        return Arguments.createMap().apply {
            putString("id", obj.optString("id"))
            putString("name", obj.optString("name"))
            putString("nativeFontName", obj.optString("nativeFontName"))
            putString("filePath", obj.optString("filePath"))
            putString("extension", obj.optString("extension", "ttf"))
            putDouble("addedAt", obj.optLong("addedAt", 0L).toDouble())
        }
    }
}
