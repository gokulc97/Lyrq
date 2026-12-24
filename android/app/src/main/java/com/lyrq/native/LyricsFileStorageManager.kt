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

    private val sourceExtensions = listOf("lrc", "ttml", "yrc", "yaml", "yml", "txt")

    private fun resolveTargetSourceFile(
        category: String,
        artist: String,
        songTitle: String,
        sourceFilename: String
    ): File {
        val safeCat = when (category) {
            "Created", "Exports", "Downloads" -> category
            else -> "Downloads"
        }
        val safeArtist = sanitizeName(artist, "Unknown Artist")
        val cleaned = sourceFilename.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_")
            .ifBlank { "${sanitizeName(songTitle, "Untitled")}.lrc" }
        val folder = File(File(baseDir, safeCat), safeArtist)
        if (!folder.exists()) folder.mkdirs()
        val dest = File(folder, cleaned)
        val stem = dest.nameWithoutExtension
        folder.listFiles()?.forEach { sibling ->
            if (
                sibling.isFile &&
                sibling.absolutePath != dest.absolutePath &&
                sibling.nameWithoutExtension == stem &&
                !sibling.name.endsWith(".json", ignoreCase = true) &&
                sourceExtensions.contains(sibling.extension.lowercase())
            ) {
                try {
                    sibling.delete()
                } catch (_: Exception) {
                }
            }
        }
        return dest
    }

    private fun findCompanionSourceFiles(jsonFile: File): List<File> {
        val parent = jsonFile.parentFile ?: return emptyList()
        val stem = jsonFile.nameWithoutExtension
        val prefix = "${stem}_"
        return parent.listFiles()?.filter { sibling ->
            sibling.isFile &&
                !sibling.name.endsWith(".json", ignoreCase = true) &&
                sourceExtensions.contains(sibling.extension.lowercase()) &&
                (sibling.nameWithoutExtension == stem || sibling.nameWithoutExtension.startsWith(prefix))
        } ?: emptyList()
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

    fun saveSourceFile(
        category: String,
        artist: String,
        songTitle: String,
        sourceFilename: String,
        rawContent: String
    ): WritableMap {
        val target = resolveTargetSourceFile(category, artist, songTitle, sourceFilename)
        target.writeText(rawContent, Charsets.UTF_8)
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
        val companions = findCompanionSourceFiles(file)
        val deletedMain = file.delete()
        companions.forEach { companion ->
            try {
                if (companion.canonicalPath.startsWith(baseDir.canonicalPath)) {
                    companion.delete()
                }
            } catch (_: Exception) {
            }
        }
        return deletedMain
    }

    fun renameLyricsJson(filePath: String, newFilename: String): WritableMap? {
        val file = File(filePath)
        if (!file.exists() || !file.canonicalPath.startsWith(baseDir.canonicalPath)) {
            return null
        }
        val companions = findCompanionSourceFiles(file)
        val safeStem = sanitizeName(newFilename.removeSuffix(".json"), "Lyrics")
        val safeName = "$safeStem.json"
        val dest = File(file.parentFile, safeName)
        if (!file.renameTo(dest)) return null
        if (companions.size == 1) {
            val comp = companions.first()
            val ext = comp.extension
            if (ext.isNotBlank()) {
                try {
                    comp.renameTo(File(file.parentFile, "$safeStem.$ext"))
                } catch (_: Exception) {
                }
            }
        }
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
            val processing = json.optJSONObject("processing")
            val convSummary = processing?.optJSONObject("conversionSummary")
            val origSnap = processing?.optJSONObject("originalImportedSnapshot")
            val sourceSyncLevel = convSummary?.optString("analyzedSourceLevel", "")
                ?.takeIf { it.isNotBlank() }
                ?: origSnap?.optString("syncLevel", "")?.takeIf { it.isNotBlank() }
                ?: ""
            val status = sync?.optString("status", "not_synchronized") ?: "not_synchronized"
            val timingSource = sync?.optString("timingSource", "none") ?: "none"
            val companionSource = findCompanionSourceFiles(file).firstOrNull()?.absolutePath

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
                if (sourceSyncLevel.isNotBlank()) {
                    putString("sourceSyncLevel", sourceSyncLevel)
                }
                putString("language", meta?.optString("language", "und") ?: "und")
                putString("originalFormat", meta?.optString("originalFormat", "") ?: "")
                val sourceTrackId = meta?.optString("sourceTrackId", "")?.takeIf { it.isNotBlank() }
                if (sourceTrackId != null) {
                    putString("sourceTrackId", sourceTrackId)
                }
                putString("sourceType", meta?.optString("sourceType", "downloaded") ?: "downloaded")
                putBoolean("autoDownloaded", meta?.optBoolean("autoDownloaded", false) ?: false)
                if (companionSource != null) {
                    putString("sourceFilePath", companionSource)
                }
                putBoolean("hasEstimatedTiming", status.contains("estimated") || timingSource == "estimated")
                putBoolean("hasVerifiedTiming", status.contains("verified") || timingSource == "manually_verified" || timingSource == "provider")
                putString("updatedAt", meta?.optString("updatedAt", "") ?: "")
            }
        } catch (_: Exception) {
            null
        }
    }
}
