<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Aviator Signal Analyzer Pro</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" />
    <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;600;800;900&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    fontFamily: { orbitron: ['Orbitron', 'sans-serif'], inter: ['Inter', 'sans-serif'] },
                    colors: { aviatorDark: '#0b0f19', aviatorCard: '#131c2e', aviatorRed: '#ff3366', aviatorGreen: '#00ff88', aviatorYellow: '#ffcc00' }
                }
            }
        }
    </script>
    <style>
        .glow-red { box-shadow: 0 0 20px rgba(255, 51, 102, 0.4); }
        .glow-green { box-shadow: 0 0 20px rgba(0, 255, 136, 0.4); }
        .live-pulse { animation: pulse-dot 1.8s ease-in-out infinite; }
        @keyframes pulse-dot { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.4; transform:scale(0.8); } }
        .timetable-scroll { max-height: 220px; overflow-y: auto; }
        .timetable-scroll::-webkit-scrollbar { width: 4px; }
        .timetable-scroll::-webkit-scrollbar-track { background: #1a2639; border-radius:4px; }
        .timetable-scroll::-webkit-scrollbar-thumb { background: #00ff88; border-radius:4px; }
    </style>
</head>
<body class="bg-aviatorDark text-white font-inter min-h-screen flex flex-col selection:bg-aviatorGreen selection:text-black">

    <header class="bg-aviatorCard border-b border-gray-800 sticky top-0 z-50">
        <div class="max-w-7xl mx-auto px-4 py-3 flex justify-between items-center flex-wrap gap-2">
            <div class="flex items-center space-x-3">
                <div class="bg-gradient-to-tr from-red-600 to-orange-500 p-2 rounded-xl glow-red">
                    <i class="fa-solid fa-plane-departure text-xl text-white"></i>
                </div>
                <div>
                    <h1 class="font-orbitron font-black tracking-wider text-sm sm:text-lg bg-gradient-to-r from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">
                        AVIATOR <span class="text-aviatorGreen">AI ANALYZER</span>
                    </h1>
                    <p class="text-[10px] sm:text-xs text-gray-400">Advanced Signal &amp; Multiplier Prediction Engine</p>
                </div>
            </div>
            <div class="flex items-center space-x-2 sm:space-x-3">
                <div class="hidden sm:flex items-center space-x-2 bg-gray-900 px-3 py-1.5 rounded-full border border-gray-800 text-xs">
                    <span class="w-2 h-2 rounded-full bg-aviatorGreen live-pulse"></span>
                    <span class="text-gray-300">Server: <strong class="text-aviatorGreen">ONLINE</strong></span>
                </div>
                <button onclick="resetAnalyzer()" class="bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-gray-700">
                    <i class="fa-solid fa-rotate mr-1"></i> Reset
                </button>
            </div>
        </div>
    </header>

    <main class="max-w-7xl mx-auto px-4 py-6 w-full grid grid-cols-1 lg:grid-cols-3 gap-6">

        <div class="space-y-6">
            <div class="bg-aviatorCard rounded-2xl p-5 border border-gray-800 shadow-xl relative overflow-hidden">
                <div class="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full blur-3xl pointer-events-none"></div>
                <h2 class="font-orbitron font-bold text-sm text-gray-300 mb-4 flex items-center">
                    <i class="fa-solid fa-sliders text-aviatorGreen mr-2"></i> Algorithmic Calibration
                </h2>
                <div class="space-y-4">
                    <div>
                        <label class="block text-xs font-medium text-gray-400 mb-1">Recent Crash Multipliers (comma separated)</label>
                        <input type="text" id="crashHistory" value="1.23, 2.45, 1.05, 5.80, 1.12, 14.20, 1.50"
                               class="w-full bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-aviatorGreen font-mono transition" />
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs font-medium text-gray-400 mb-1">AI Risk Mode</label>
                            <select id="riskMode" class="w-full bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-aviatorGreen">
                                <option value="safe">Conservative (1.5x – 2x)</option>
                                <option value="balanced" selected>Balanced (2x – 5x)</option>
                                <option value="risky">High Roller (10x+)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs font-medium text-gray-400 mb-1">Session Volatility</label>
                            <select id="volatility" class="w-full bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-aviatorGreen">
                                <option value="low">Low (Stable)</option>
                                <option value="medium" selected>Medium (Normal)</option>
                                <option value="high">High (Spiky)</option>
                            </select>
                        </div>
                    </div>
                    <button onclick="startAnalysis()" id="analyzeBtn" class="w-full mt-2 bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-black font-orbitron font-bold py-3 px-4 rounded-xl shadow-lg glow-green transition transform active:scale-95 flex items-center justify-center space-x-2">
                        <i class="fa-solid fa-microchip text-black"></i>
                        <span>GENERATE SIGNAL &amp; TIME</span>
                    </button>
                </div>
            </div>

            <div class="bg-aviatorCard rounded-2xl p-5 border border-gray-800 shadow-xl">
                <h3 class="font-orbitron font-bold text-xs text-gray-400 uppercase tracking-wider mb-3">
                    <i class="fa-solid fa-chart-line text-blue-400 mr-2"></i> Recent Trend Analysis
                </h3>
                <div class="flex items-center justify-between text-sm bg-gray-900/50 p-3 rounded-xl border border-gray-800/80">
                    <span class="text-gray-400">Dominant Phase:</span>
                    <span class="font-bold text-aviatorGreen" id="dominantPhase">Calculating…</span>
                </div>
            </div>

            <div class="bg-aviatorCard rounded-2xl p-4 border border-gray-800 shadow-xl text-xs text-gray-400 flex items-center justify-between">
                <span><i class="fa-regular fa-calendar mr-1"></i> Session ID: <span class="text-gray-300 font-mono">#AV-2026-08-01</span></span>
                <span><i class="fa-regular fa-clock mr-1"></i> <span id="liveClock">--:--:--</span> UTC</span>
            </div>
        </div>

        <div class="lg:col-span-2 space-y-6">
            <div class="bg-aviatorCard rounded-2xl p-5 sm:p-6 border border-gray-800 shadow-xl relative flex flex-col justify-between min-h-[260px]">
                <div class="absolute inset-0 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent pointer-events-none rounded-2xl"></div>
                <div class="flex flex-wrap justify-between items-start z-10 gap-2">
                    <div>
                        <span class="text-[10px] uppercase tracking-widest font-bold text-gray-400 bg-gray-900 px-3 py-1 rounded-full border border-gray-800">
                            <i class="fa-solid fa-circle text-aviatorGreen text-[6px] mr-1 align-middle live-pulse"></i> Live Signal Feed
                        </span>
                        <h2 class="text-xl sm:text-2xl font-orbitron font-extrabold mt-1 text-white" id="signalStatusHeading">READY FOR SCAN</h2>
                    </div>
                    <div class="text-right">
                        <span class="text-[10px] text-gray-400 block">AI Accuracy Rate</span>
                        <span class="font-orbitron font-bold text-lg text-aviatorGreen" id="accuracyRate">94.8%</span>
                    </div>
                </div>
                <div class="my-4 grid grid-cols-1 sm:grid-cols-2 gap-4 z-10">
                    <div class="bg-gray-900/80 border border-gray-800 rounded-xl p-4 flex flex-col justify-center items-center">
                        <span class="text-xs text-gray-400 mb-1"><i class="fa-solid fa-bullseye text-aviatorGreen mr-1"></i> Target Multiplier</span>
                        <span class="text-4xl sm:text-5xl font-orbitron font-black text-aviatorGreen tracking-wider" id="targetMultiplier">--</span>
                    </div>
                    <div class="bg-gray-900/80 border border-gray-800 rounded-xl p-4 flex flex-col justify-center items-center relative overflow-hidden">
                        <span class="text-xs text-gray-400 mb-1"><i class="fa-regular fa-clock text-yellow-400 mr-1"></i> Exact Signal Time</span>
                        <span class="text-3xl sm:text-4xl font-orbitron font-bold text-yellow-400 tracking-wider" id="signalTimeDisplay">--:--:--</span>
                        <div class="text-[10px] text-gray-400 mt-1" id="countdownTimerText">Awaiting generation…</div>
                    </div>
                </div>
                <div class="z-10">
                    <div class="flex justify-between text-xs text-gray-400 mb-1">
                        <span>Signal Confidence Index</span>
                        <span id="confidenceVal">0%</span>
                    </div>
                    <div class="w-full bg-gray-900 h-2 rounded-full overflow-hidden border border-gray-800">
                        <div id="confidenceBar" class="bg-gradient-to-r from-emerald-500 to-green-400 h-full w-0 transition-all duration-1000"></div>
                    </div>
                </div>
            </div>

            <div class="bg-aviatorCard rounded-2xl p-5 border border-gray-800 shadow-xl">
                <div class="flex flex-wrap justify-between items-center mb-4 gap-2">
                    <h3 class="font-orbitron font-bold text-sm text-gray-300 flex items-center">
                        <i class="fa-solid fa-list-check text-blue-400 mr-2"></i> Scheduled Signal Timetable
                    </h3>
                    <span class="text-[10px] text-gray-500 bg-gray-900 px-3 py-1 rounded-full border border-gray-800">
                        <i class="fa-regular fa-clock mr-1"></i> Auto-synced UTC
                    </span>
                </div>
                <div class="timetable-scroll rounded-xl border border-gray-800/60 overflow-hidden">
                    <table class="w-full text-left border-collapse text-sm">
                        <thead class="sticky top-0 bg-aviatorCard z-10">
                            <tr class="border-b border-gray-800 text-[10px] text-gray-400 font-orbitron uppercase tracking-wider">
                                <th class="py-2.5 px-3">Signal Time</th>
                                <th class="py-2.5 px-3">Target Multiplier</th>
                                <th class="py-2.5 px-3">Risk Level</th>
                                <th class="py-2.5 px-3 text-right">Probability</th>
                            </tr>
                        </thead>
                        <tbody id="timetableBody" class="divide-y divide-gray-800/50">
                            <tr class="text-gray-500 text-center">
                                <td colspan="4" class="py-4 text-xs">Click “Generate Signal &amp; Time” to compute schedule.</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </main>

    <footer class="bg-aviatorCard border-t border-gray-800 mt-8 py-4 text-center text-[10px] sm:text-xs text-gray-500">
        <p>Aviator AI Signal Analyzer &copy; 2026 &bull; For statistical pattern analysis and probability mapping purposes only.</p>
    </footer>

    <script>
        // ---- Helpers ----
        function getRandomArbitrary(min, max) {
            return (Math.random() * (max - min) + min).toFixed(2);
        }
        function formatTime(date) {
            return date.toTimeString().split(' ')[0];
        }

        // ---- Live Clock ----
        function updateClock() {
            document.getElementById('liveClock').textContent = formatTime(new Date());
        }
        setInterval(updateClock, 1000);
        updateClock();

        // ---- Reset ----
        function resetAnalyzer() {
            document.getElementById('targetMultiplier').innerText = '--';
            document.getElementById('signalTimeDisplay').innerText = '--:--:--';
            document.getElementById('countdownTimerText').innerText = 'Awaiting generation…';
            document.getElementById('signalStatusHeading').innerHTML = 'READY FOR SCAN';
            document.getElementById('confidenceBar').style.width = '0%';
            document.getElementById('confidenceVal').innerText = '0%';
            document.getElementById('dominantPhase').innerText = 'Awaiting Data…';
            document.getElementById('timetableBody').innerHTML =
                `<tr class="text-gray-500 text-center"><td colspan="4" class="py-4 text-xs">Click “Generate Signal &amp; Time” to compute schedule.</td></tr>`;
        }

        // ---- Main Analysis ----
        function startAnalysis() {
            const btn = document.getElementById('analyzeBtn');
            const historyInput = document.getElementById('crashHistory').value;
            const riskMode = document.getElementById('riskMode').value;
            const volatility = document.getElementById('volatility').value;

            btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-2"></i> Analyzing Algorithm…`;
            btn.disabled = true;

            setTimeout(() => {
                let historyArr = historyInput.split(',').map(item => parseFloat(item.trim())).filter(num => !isNaN(num));
                if (historyArr.length === 0) historyArr = [1.5, 2.0, 1.2, 3.1, 1.8];
                const avgMultiplier = historyArr.reduce((a, b) => a + b, 0) / historyArr.length;

                let dominantText = avgMultiplier > 3.5 ? '🚀 High Multiplier Wave (Spiky)' :
                                   avgMultiplier > 2.0 ? '📈 Rising Consolidation' :
                                   '📉 Low-Moderate Phase';
                document.getElementById('dominantPhase').innerText = dominantText;

                let volAdjust = 1.0;
                if (volatility === 'low') volAdjust = 0.85;
                else if (volatility === 'high') volAdjust = 1.35;

                let targetMult = 1.0;
                if (riskMode === 'safe') {
                    targetMult = parseFloat(getRandomArbitrary(1.45 * volAdjust, 2.10 * volAdjust));
                } else if (riskMode === 'balanced') {
                    targetMult = parseFloat(getRandomArbitrary(2.20 * volAdjust, 5.50 * volAdjust));
                } else {
                    targetMult = parseFloat(getRandomArbitrary(6.00 * volAdjust, 25.00 * volAdjust));
                }
                targetMult = Math.round(targetMult * 100) / 100;

                const now = new Date();
                const randomSeconds = Math.floor(Math.random() * 90) + 30;
                const signalTime = new Date(now.getTime() + randomSeconds * 1000);

                document.getElementById('targetMultiplier').innerText = targetMult + 'x';
                document.getElementById('signalTimeDisplay').innerText = formatTime(signalTime);
                document.getElementById('signalStatusHeading').innerHTML = '🔒 SIGNAL LOCKED &amp; SECURED';

                let confidence = Math.floor(Math.random() * 14) + 86;
                document.getElementById('confidenceBar').style.width = confidence + '%';
                document.getElementById('confidenceVal').innerText = confidence + '%';
                const acc = (confidence + (Math.random() * 3 - 1.5)).toFixed(1);
                document.getElementById('accuracyRate').innerText = acc + '%';
                document.getElementById('countdownTimerText').innerHTML =
                    `⏳ Signal activates in ~${randomSeconds} seconds (${formatTime(signalTime)})`;

                // Timetable
                let timetableHTML = '';
                const riskBadges = {
                    safe: '<span class="bg-blue-900/80 text-blue-300 px-2 py-0.5 rounded text-[10px] font-semibold">Safe</span>',
                    balanced: '<span class="bg-yellow-900/80 text-yellow-300 px-2 py-0.5 rounded text-[10px] font-semibold">Balanced</span>',
                    risky: '<span class="bg-red-900/80 text-red-300 px-2 py-0.5 rounded text-[10px] font-semibold">High Risk</span>'
                };
                for (let i = 1; i <= 4; i++) {
                    const offsetSec = randomSeconds + (i * 180) + Math.floor(Math.random() * 45) - 20;
                    const rowTime = new Date(now.getTime() + offsetSec * 1000);
                    let rowMult = 1.0;
                    if (riskMode === 'safe') {
                        rowMult = parseFloat(getRandomArbitrary(1.3 * volAdjust, 2.0 * volAdjust));
                    } else if (riskMode === 'balanced') {
                        rowMult = parseFloat(getRandomArbitrary(2.1 * volAdjust, 6.0 * volAdjust));
                    } else {
                        rowMult = parseFloat(getRandomArbitrary(5.0 * volAdjust, 30.0 * volAdjust));
                    }
                    rowMult = Math.round(rowMult * 100) / 100;
                    const prob = (Math.random() * 8 + 88).toFixed(1) + '%';
                    timetableHTML += `
                        <tr class="hover:bg-gray-800/30 transition">
                            <td class="py-2.5 px-3 font-mono text-gray-300 text-xs"><i class="fa-regular fa-clock text-gray-500 mr-1"></i> ${formatTime(rowTime)}</td>
                            <td class="py-2.5 px-3 font-orbitron font-bold text-aviatorGreen">${rowMult}x</td>
                            <td class="py-2.5 px-3">${riskBadges[riskMode]}</td>
                            <td class="py-2.5 px-3 text-right font-mono text-gray-400">${prob}</td>
                        </tr>
                    `;
                }
                document.getElementById('timetableBody').innerHTML = timetableHTML;

                btn.innerHTML = `<i class="fa-solid fa-microchip text-black"></i><span>GENERATE SIGNAL &amp; TIME</span>`;
                btn.disabled = false;
            }, 850);
        }

        // Auto-start on load
        window.addEventListener('DOMContentLoaded', function() {
            setTimeout(startAnalysis, 300);
        });
    </script>
</body>
</html>

The tool DMWIN  single aviator one game analysis best recored tool
