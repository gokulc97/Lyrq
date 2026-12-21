package com.lyrq

import android.app.Application
import android.graphics.Typeface
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.load
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.soloader.SoLoader
import com.lyrq.native.CustomFontStorageManager
import com.lyrq.native.KaraokeTextLayoutHelper
import com.lyrq.native.LyrqPackage

class MainApplication : Application(), ReactApplication {

    override val reactNativeHost: ReactNativeHost =
        object : DefaultReactNativeHost(this) {
            override fun getPackages(): List<ReactPackage> =
                PackageList(this).packages.apply {
                    add(LyrqPackage())
                }

            override fun getJSMainModuleName(): String = "index"
            override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG
            override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
            override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
        }

    override val reactHost: ReactHost
        get() = getDefaultReactHost(applicationContext, reactNativeHost)

    override fun onCreate() {
        super.onCreate()
        SoLoader.init(this, false)
        KaraokeTextLayoutHelper.init(this)
        val fontManager = ReactFontManager.getInstance()
        KaraokeTextLayoutHelper.loadBundledTypeface("Poppins-Bold")?.let { tf ->
            fontManager.setTypeface("Poppins-Bold", Typeface.NORMAL, tf)
            fontManager.setTypeface("Poppins-Bold", Typeface.BOLD, tf)
            fontManager.setTypeface("Poppins-Bold", Typeface.ITALIC, tf)
            fontManager.setTypeface("Poppins-Bold", Typeface.BOLD_ITALIC, tf)
            fontManager.setTypeface("poppins", Typeface.NORMAL, tf)
            fontManager.setTypeface("poppins", Typeface.BOLD, tf)
        }
        KaraokeTextLayoutHelper.loadBundledTypeface("Raybees-Regular")?.let { tf ->
            fontManager.setTypeface("Raybees-Regular", Typeface.NORMAL, tf)
            fontManager.setTypeface("Raybees-Regular", Typeface.BOLD, tf)
            fontManager.setTypeface("Raybees-Regular", Typeface.ITALIC, tf)
            fontManager.setTypeface("Raybees-Regular", Typeface.BOLD_ITALIC, tf)
            fontManager.setTypeface("raybees", Typeface.NORMAL, tf)
            fontManager.setTypeface("raybees", Typeface.BOLD, tf)
        }
        CustomFontStorageManager(this).preloadAllIntoRuntime()
        if (BuildConfig.IS_NEW_ARCHITECTURE_ENABLED) {
            load()
        }
    }
}
