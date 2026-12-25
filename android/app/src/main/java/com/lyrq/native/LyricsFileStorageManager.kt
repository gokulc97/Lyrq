package com.lyrq.native

import android.content.Context
import android.util.AtomicFile
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import org.json.JSONObject
import java.io.File

class LyricsFileStorageManager(private val context: Context) {

    private val baseDir = File(context.filesDir, "Lyrq/Lyrics")

    private fun sanitizeName(name: String, fallback: String): String {
        val cleaned = name.trim().replace(Regex("[\\\\/:*?\"<>|]"), "_").replace(Regex("\\s+"), " ")
        return if (cleaned.isBlank() || cleaned == "." || cleaned == "..") fallback else cleaned.take(80)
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
        val rawName = customFilename?.takeIf { it.isNotBlank() }?.also {
            require(it == File(it).name && !it.contains('\\')) { "Invalid lyrics file name" }
        } ?: sanitizeName(songTitle, "Untitled")
        val finalName = if (rawName.endsWith(".json", ignoreCase = true)) rawName else "$rawName.json"
        val folder = File(File(baseDir, safeCat), safeArtist)
        if (!folder.exists()) folder.mkdirs()
        return File(folder, finalName)
    }

    private val sourceExtensions = listOf("lrc", "ttml", "yrc", "yaml", "yml", "txt", "source-json")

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
        require(sourceExtensions.contains(File(cleaned).extension.lowercase())) { "Invalid source format" }
        return File(folder, cleaned)
    }

    // A suffix such as "_EN" belongs to another JSON document. Checking
    // exact paths also avoids listing the entire artist folder per song.
    private fun findCompanionSourceFiles(jsonFile: File): List<File> {
        val parent = jsonFile.parentFile ?: return emptyList()
        return sourceExtensions.map { File(parent, "${jsonFile.nameWithoutExtension}.$it") }
            .filter { it.isFile }
    }

    private fun writeAtomic(file: File, text: String) {
        val atomic = AtomicFile(file)
        val stream = atomic.startWrite()
        try {
            stream.write(text.toByteArray(Charsets.UTF_8))
            atomic.finishWrite(stream)
        } catch (e: Exception) {
            atomic.failWrite(stream)
            throw e
        }
    }

    fun saveLyricsJson(
        category: String,
        artist: String,
        songTitle: String,
        customFilename: String?,
        jsonContent: String
    ): WritableMap {
        val target = resolveTargetFile(category, artist, songTitle, customFilename)
        writeAtomic(target, jsonContent)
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
        writeAtomic(target, rawContent)
        findCompanionSourceFiles(target).filter { it != target }.forEach { it.delete() }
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
        return target.exists() || findCompanionSourceFiles(target).isNotEmpty()
    }

    fun readLyricsJson(filePath: String): String? {
        val file = File(filePath)
        if (!file.isFile || !file.extension.equals("json", true) ||
            !file.canonicalPath.startsWith(baseDir.canonicalPath + File.separator)) {
            return null
        }
        return file.readText(Charsets.UTF_8)
    }

    fun deleteLyricsJson(filePath: String): Boolean {
        val file = File(filePath)
        if (!file.isFile || !file.extension.equals("json", true) ||
            !file.canonicalPath.startsWith(baseDir.canonicalPath + File.separator)) {
            return false
        }
        val companions = findCompanionSourceFiles(file)
        if (!file.delete()) return false
        companions.forEach { it.delete() }
        return true
    }

    fun renameLyricsJson(filePath: String, newFilename: String): WritableMap? {
        val file = File(filePath)
        if (!file.isFile || !file.extension.equals("json", true) ||
            !file.canonicalPath.startsWith(baseDir.canonicalPath + File.separator)) {
            return null
        }
        val companions = findCompanionSourceFiles(file)
        val safeStem = sanitizeName(newFilename.removeSuffix(".json"), "Lyrics")
        val safeName = "$safeStem.json"
        val dest = File(file.parentFile, safeName)
        if (file != dest) {
            if (dest.exists() || findCompanionSourceFiles(dest).isNotEmpty()) return null
            val moved = mutableListOf<Pair<File, File>>()
            for (src in companions + file) {
                val next = if (src == file) dest else File(file.parentFile, "$safeStem.${src.extension}")
                if (!src.renameTo(next)) {
                    moved.asReversed().forEach { (from, to) -> to.renameTo(from) }
                    return null
                }
                moved.add(src to next)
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
            val sourceType = meta?.optString("sourceType", "downloaded") ?: "downloaded"

            Arguments.createMap().apply {
                putString("documentId", json.optString("documentId", file.nameWithoutExtension))
                putString("filePath", file.absolutePath)
                putString("category", category)
                putString("filename", file.name)
                putString("title", meta?.optString("title", file.nameWithoutExtension) ?: file.nameWithoutExtension)
                putString("artist", meta?.optString("artist", file.parentFile?.name ?: "Unknown") ?: "Unknown")
                putString("album", meta?.optString("album", "") ?: "")
                putDouble("durationMs", meta?.optDouble("durationMs", 0.0) ?: 0.0)
                putBoolean("userProtected", category == "Created" ||
                    sourceType == "created" || sourceType == "imported" ||
                    meta?.optBoolean("userSelected") == true ||
                    timingSource == "manually_verified" || (processing?.optInt("manualCorrectionsCount") ?: 0) > 0)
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
                putString("sourceType", sourceType)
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
