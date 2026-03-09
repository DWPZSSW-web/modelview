window.addEventListener('load', () => {
    const viewer = document.getElementById('mainViewer') as any;
    const fileInput = document.getElementById('fileInput') as HTMLInputElement;
    const dimContainer = document.getElementById('dimContainer');
    
    // UI 按钮
    const measureToggle = document.getElementById('measureToggle');
    const roamingToggle = document.getElementById('roamingToggle');
    const rotateToggle = document.getElementById('rotateToggle');
    const clearBtn = document.getElementById('clearBtn');
    const modeText = document.getElementById('modeText');
    const statusIndicator = document.getElementById('statusIndicator');
    const emptyState = document.getElementById('emptyState');
    const uploadTrigger = document.getElementById('uploadTrigger');

    // 参数控制
    const scaleSlider = document.getElementById('scaleSlider') as HTMLInputElement;
    const expSlider = document.getElementById('expSlider') as HTMLInputElement;
    const envSelect = document.getElementById('envSelect') as HTMLSelectElement;
    
    // BBox UI
    const bboxPanel = document.getElementById('bboxPanel');
    const bboxX = document.getElementById('bboxX');
    const bboxY = document.getElementById('bboxY');
    const bboxZ = document.getElementById('bboxZ');

    let isMeasureMode = false;
    let isRoamingMode = false;
    let clickPoints: any[] = [];
    let savedDimensions: { p1: any, p2: any, id: number }[] = [];

    // --- 材质修复 ---
    viewer.addEventListener('load', () => {
        if (viewer.model) {
            viewer.model.materials.forEach((m: any) => m.setDoubleSided(true));
        }
        console.log("Professional Studio: Model Loaded & Materials Fixed.");
    });

    // --- 第一人称漫游 (WASD+EQ) ---
    const keys: Record<string, boolean> = {};
    window.addEventListener('keydown', (e) => keys[e.code] = true);
    window.addEventListener('keyup', (e) => keys[e.code] = false);

    const updateMovement = () => {
        if (isRoamingMode) {
            const orbit = viewer.getCameraOrbit(); // {theta, phi, radius}
            const target = viewer.getCameraTarget(); // {x, y, z}
            const theta = orbit.theta;
            const speed = 0.05;
            let dx = 0, dy = 0, dz = 0;

            if (keys['KeyW']) { dx -= Math.sin(theta) * speed; dz -= Math.cos(theta) * speed; }
            if (keys['KeyS']) { dx += Math.sin(theta) * speed; dz += Math.cos(theta) * speed; }
            if (keys['KeyA']) { dx -= Math.cos(theta) * speed; dz += Math.sin(theta) * speed; }
            if (keys['KeyD']) { dx += Math.cos(theta) * speed; dz -= Math.sin(theta) * speed; }
            if (keys['KeyE']) dy += speed;
            if (keys['KeyQ']) dy -= speed;

            if (dx || dy || dz) {
                viewer.cameraTarget = `${target.x + dx}m ${target.y + dy}m ${target.z + dz}m`;
            }
        }
        requestAnimationFrame(updateMovement);
    };
    updateMovement();

    // --- CAD 风格 SVG 标注同步 ---
    const renderCADLabels = () => {
        if (!dimContainer) return;
        dimContainer.innerHTML = '';

        savedDimensions.forEach(dim => {
            const s1 = viewer.getScreenPosition(dim.p1);
            const s2 = viewer.getScreenPosition(dim.p2);

            if (!s1 || !s2) return;

            // 计算物理距离 (毫米)
            const dist = Math.sqrt(
                Math.pow(dim.p2.x - dim.p1.x, 2) + 
                Math.pow(dim.p2.y - dim.p1.y, 2) + 
                Math.pow(dim.p2.z - dim.p1.z, 2)
            );
            const labelStr = `${(dist * 1000).toFixed(2)} mm`;

            // 1. 主测量线
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", s1.x.toString());
            line.setAttribute("y1", s1.y.toString());
            line.setAttribute("x2", s2.x.toString());
            line.setAttribute("y2", s2.y.toString());
            line.classList.add("dim-line");
            dimContainer.appendChild(line);

            // 2. CAD 斜短划线 (Ticks)
            const angle = Math.atan2(s2.y - s1.y, s2.x - s1.x);
            const tickSize = 10;
            [s1, s2].forEach(pt => {
                const tick = document.createElementNS("http://www.w3.org/2000/svg", "line");
                // 绘制 45 度斜线
                const xOffset = Math.cos(angle + Math.PI/4) * tickSize;
                const yOffset = Math.sin(angle + Math.PI/4) * tickSize;
                tick.setAttribute("x1", (pt.x - xOffset).toString());
                tick.setAttribute("y1", (pt.y - yOffset).toString());
                tick.setAttribute("x2", (pt.x + xOffset).toString());
                tick.setAttribute("y2", (pt.y + yOffset).toString());
                tick.classList.add("dim-tick");
                dimContainer.appendChild(tick);
            });

            // 3. 尺寸标签
            const midX = (s1.x + s2.x) / 2;
            const midY = (s1.y + s2.y) / 2;
            
            const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            const padH = 14, padW = labelStr.length * 7;
            bg.setAttribute("x", (midX - padW/2).toString());
            bg.setAttribute("y", (midY - padH/2).toString());
            bg.setAttribute("width", padW.toString());
            bg.setAttribute("height", padH.toString());
            bg.classList.add("dim-text-bg");
            dimContainer.appendChild(bg);

            const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
            txt.setAttribute("x", midX.toString());
            txt.setAttribute("y", midY.toString());
            txt.classList.add("dim-text");
            txt.textContent = labelStr;
            dimContainer.appendChild(txt);
        });
    };

    // 每一帧或相机改变时更新
    viewer.addEventListener('camera-change', renderCADLabels);

    // --- 捕捉与交互 ---
    viewer.addEventListener('click', (e: MouseEvent) => {
        if (!isMeasureMode || !viewer.src) return;

        const rect = viewer.getBoundingClientRect();
        const hit = viewer.positionAndNormalFromPoint(e.clientX - rect.left, e.clientY - rect.top);

        if (hit) {
            const pos = hit.position;
            clickPoints.push(pos);

            // 放置捕捉锚点
            const dot = document.createElement('div');
            dot.className = 'snap-point';
            dot.slot = `hotspot-p-${Date.now()}`;
            dot.setAttribute('data-position', `${pos.x} ${pos.y} ${pos.z}`);
            viewer.appendChild(dot);

            if (clickPoints.length === 2) {
                savedDimensions.push({ p1: clickPoints[0], p2: clickPoints[1], id: Date.now() });
                clickPoints = [];
                renderCADLabels();
                clearBtn?.classList.remove('hidden');
            }
        }
    });

    // 双击模型展示总包围盒尺寸
    viewer.addEventListener('dblclick', () => {
        if (!viewer.model) return;
        const dims = viewer.getDimensions();
        bboxX!.innerText = (dims.x * 1000).toFixed(2);
        bboxY!.innerText = (dims.y * 1000).toFixed(2);
        bboxZ!.innerText = (dims.z * 1000).toFixed(2);
        bboxPanel?.classList.remove('hidden');
        clearBtn?.classList.remove('hidden');
        
        // 自动聚焦
        viewer.cameraOrbit = "auto auto auto";
        viewer.cameraTarget = "auto auto auto";
    });

    // --- 工具栏切换 ---
    measureToggle?.addEventListener('click', () => {
        isMeasureMode = !isMeasureMode;
        isRoamingMode = false;
        
        viewer.classList.toggle('cursor-snap', isMeasureMode);
        measureToggle.classList.toggle('btn-active-red', isMeasureMode);
        roamingToggle?.classList.remove('btn-active-blue');
        
        if (isMeasureMode) {
            modeText!.innerText = "CAD 捕捉测量模式";
            statusIndicator!.className = "w-2 h-2 bg-red-500 rounded-full animate-pulse";
            viewer.autoRotate = false;
            rotateToggle?.classList.remove('btn-active-blue');
        } else {
            modeText!.innerText = "浏览模式";
            statusIndicator!.className = "w-2 h-2 bg-green-500 rounded-full";
        }
    });

    roamingToggle?.addEventListener('click', () => {
        isRoamingMode = !isRoamingMode;
        isMeasureMode = false;
        
        viewer.classList.remove('cursor-snap');
        roamingToggle.classList.toggle('btn-active-blue', isRoamingMode);
        measureToggle?.classList.remove('btn-active-red');
        
        if (isRoamingMode) {
            modeText!.innerText = "漫游漫游 (WASD+EQ)";
            statusIndicator!.className = "w-2 h-2 bg-blue-500 rounded-full animate-pulse";
            viewer.autoRotate = false;
            rotateToggle?.classList.remove('btn-active-blue');
        } else {
            modeText!.innerText = "浏览模式";
            statusIndicator!.className = "w-2 h-2 bg-green-500 rounded-full";
        }
    });

    rotateToggle?.addEventListener('click', () => {
        viewer.autoRotate = !viewer.autoRotate;
        rotateToggle.classList.toggle('btn-active-blue', viewer.autoRotate);
    });

    clearBtn?.addEventListener('click', () => {
        savedDimensions = [];
        clickPoints = [];
        dimContainer!.innerHTML = '';
        viewer.querySelectorAll('.snap-point').forEach((el: any) => el.remove());
        bboxPanel?.classList.add('hidden');
        clearBtn.classList.add('hidden');
    });

    // 模型加载与调节
    uploadTrigger?.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e: any) => {
        const file = e.target.files[0];
        if (file) {
            viewer.src = URL.createObjectURL(file);
            emptyState?.classList.add('hidden');
            clearBtn?.click();
        }
    });

    scaleSlider.addEventListener('input', () => {
        const s = scaleSlider.value;
        viewer.scale = `${s} ${s} ${s}`;
        (document.getElementById('scaleVal') as HTMLElement).innerText = `${s}x`;
    });

    expSlider.addEventListener('input', () => {
        viewer.exposure = expSlider.value;
        (document.getElementById('expVal') as HTMLElement).innerText = expSlider.value;
    });

    envSelect.addEventListener('change', () => {
        viewer.environmentImage = envSelect.value;
    });
});