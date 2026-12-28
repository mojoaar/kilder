package dev.mojoaar.kilder

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import dev.mojoaar.kilder.ui.KilderApp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val graph = (application as KilderApplication).graph
        setContent {
            KilderApp(graph)
        }
    }
}
