package com.lyrq.native

import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import org.json.JSONObject
import java.io.File

class LyricsFileStorageManager(private val context: Context) {

    private val baseDir = File(context.filesDir, "Lyrq/Lyrics")

    private fun sanitizeName(name: String, fallback: String): String {
        val cleaned = name.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_").replace(Regex("\\s+"), " ")
        return if (cleaned.isBlank()) fallback else cleaned.take(80)
    }

    private fun resolveTargetFile(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?
    ): File {
        val safeCat = when (category) {
            "Created", "Exports", "Downloads" -> category
            else -> "Downloads"
        }
        val safeArtist = sanitizeName(artist, "Unknown Artist")
        val rawName = customFilename?.takeIf { it.isNotBlank() } ?: sanitizeName(songTitle, "Untitled")
        val finalName = if (rawName.endsWith(".json", ignoreCase = true)) rawName else "$rawName.json"
        val folder = File(File(baseDir, safeCat), safeArtist)
        if (!folder.exists()) folder.mkdirs()
        return File(folder, finalName)
    }

    fun saveLyricsJson(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?,
        jsonContent: String
    ): WritableMap {
        val target = resolveTargetFile(category, artist, songTitle, customFilename)
        target.writeText(jsonContent, Charsets.UTF_8)
        return Arguments.createMap().apply {
            putString("filePath", target.absolutePath)
            putString("filename", target.name)
            putString("category", category)
        }
    }

    fun checkFileExists(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?
    ): Boolean {
        val target = resolveTargetFile(category, artist, songTitle, customFilename)
        return target.exists()
    }

    fun readLyricsJson(filePath: String): String? {
        val file = File(filePath)
        if (!file.exists() || !file.canonicalPath.startsWith(baseDir.canonicalPath)) {
            return null
        }
        return file.readText(Charsets.UTF_8)
    }

    fun deleteLyricsJson(filePath: String): Boolean {
        val file = File(filePath)
        if (!file.exists() || !file.canonicalPath.startsWith(baseDir.canonicalPath)) {
            return false
        }
        return file.delete()
    }

    fun renameLyricsJson(filePath: String, newFilename: String): WritableMap? {
        val file = File(filePath)
        if (!file.exists() || !file.canonicalPath.startsWith(baseDir.canonicalPath)) {
            return null
        }
        val safeName = sanitizeName(newFilename.removeSuffix(".json"), "Lyrics") + ".json"
        val dest = File(file.parentFile, safeName)
        if (!file.renameTo(dest)) return null
        return Arguments.createMap().apply {
            putString("filePath", dest.absolutePath)
            putString("filename", dest.name)
        }
    }

    fun listAllLyricsFiles(): WritableArray {
        val arr = Arguments.createArray()
        for (cat in listOf("Downloads", "Created", "Exports")) {
            val catDir = File(baseDir, cat)
            if (!catDir.exists()) continue
            catDir.walkTopDown()
                .filter { it.isFile && it.name.endsWith(".json", ignoreCase = true) }
                .forEach { file ->
                    parseIndexItem(file, cat)?.let { arr.pushMap(it) }
                }
        }
        return arr
    }

    private fun parseIndexItem(file: File, category: String): WritableMap? {
        return try {
            val raw = file.readText(Charsets.UTF_8)
            val json = JSONObject(raw)
            val meta = json.optJSONObject("metadata")
            val sync = json.optJSONObject("sync")
            val status = sync?.optString("status", "not_synchronized") ?: "not_synchronized"
            val timingSource = sync?.optString("timingSource", "none") ?: "none"

            Arguments.createMap().apply {
                putString("documentId", json.optString("documentId", file.nameWithoutExtension))
                putString("filePath", file.absolutePath)
                putString("category", category)
                putString("filename", file.name)
                putString("title", meta?.optString("title", file.nameWithoutExtension) ?: file.nameWithoutExtension)
                putString("artist", meta?.optString("artist", file.parentFile?.name ?: "Unknown") ?: "Unknown")
                putString("album", meta?.optString("album", "") ?: "")
                putString("provider", meta?.optString("provider", "manual") ?: "manual")
                putString("syncStatus", status)
                putBoolean("hasEstimatedTiming", status.contains("estimated") || timingSource == "estimated")
                putBoolean("hasVerifiedTiming", status.contains("verified") || timingSource == "manually_verified" || timingSource == "provider")
                putString("updatedAt", meta?.optString("updatedAt", "") ?: "")
            }
        } catch (_: Exception) {
            null
        }
    }
}
