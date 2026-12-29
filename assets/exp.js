/* Experiment Shell Controller, Drawer Manager, and Pretest/Posttest Grader */
(function () {
  'use strict';

  var PRETEST_DATA = [
    {
      question: 'Which of the following resources is PRIVATE to each POSIX thread rather than shared across the process?',
      options: [
        'Global array A[] and global_sum variable',
        'Stack and CPU registers (Program Counter, Stack Pointer, working registers)',
        'Dynamically allocated heap memory from malloc()',
        'Program machine code (text segment)'
      ],
      answer: 1,
      explanation: 'All threads inside a process share code, global data, and heap memory, whereas each thread must have its own private stack for local variables and its own CPU register values.'
    },
    {
      question: 'What is the primary purpose of calling pthread_join(tid, NULL) in the main thread?',
      options: [
        'To allocate a new private stack and start a worker thread',
        'To prevent two worker threads from reading the same array element',
        'To block the calling thread until the target worker thread finishes execution',
        'To move the process onto a faster CPU core'
      ],
      answer: 2,
      explanation: 'pthread_join suspends the calling thread (placing it in the WAITING state) until the specified thread terminates, ensuring its results are ready before main proceeds.'
    },
    {
      question: 'Why does an unprotected statement like global_sum = global_sum + A[i] cause a data race when threads interleave?',
      options: [
        'Addition overflows 32-bit integers on multicore processors',
        'It compiles into separate LOAD, ADD, and STORE steps that can overlap across threads and overwrite updates',
        'POSIX threads cannot read global arrays at the same time',
        'pthread_create resets global variables to zero'
      ],
      answer: 1,
      explanation: 'Because LOAD, ADD, and STORE are not executed as one indivisible atomic step, two threads can load the same old value of global_sum and overwrite each other\'s store.'
    },
    {
      question: 'On a single-core CPU (C = 1), how do four ready worker threads make progress?',
      options: [
        'All four threads execute instructions at the exact same clock cycle',
        'Only one thread ever runs until the entire program exits, and the others never run',
        'The OS time-slices the single core among the threads via context switches (concurrency)',
        'pthread_create fails when there are more threads than CPU cores'
      ],
      answer: 2,
      explanation: 'A single CPU core executes one thread at any instant and switches rapidly among ready threads using time quanta, providing concurrency rather than physical parallelism.'
    },
    {
      question: 'If a multithreaded program takes T1 = 60 ms on 1 core and TC = 20 ms on 4 cores, what is the speedup S?',
      options: [
        '3.00x',
        '4.00x',
        '0.33x',
        '40.0x'
      ],
      answer: 0,
      explanation: 'Speedup is defined as S = T1 / TC = 60 ms / 20 ms = 3.00x.'
    }
  ];

  var POSTTEST_DATA = [
    {
      question: 'In Manual Interleaving mode with shared sum initially 0, T1 executes Read (reads 0) and T2 also executes Read (reads 0). Next, T1 writes +10, and then T2 writes +10. What is the final value of the shared sum?',
      options: [
        '20 (no update is lost)',
        '10 (one +10 update is overwritten and lost)',
        '0 (both writes fail)',
        '30 (values are added twice)'
      ],
      answer: 1,
      explanation: 'Because T2 read stale 0 into its private Register before T1 wrote 10, T2 computes 0 + 10 and writes 10 over T1\'s 10, losing +10.'
    },
    {
      question: 'What happens when pthread_join is set to OFF (Skip)?',
      options: [
        'Worker threads finish faster and produce the exact result',
        'Main exits right after creating the threads before workers finish, terminating the process with an incomplete result',
        'Shared-variable data races are automatically prevented',
        'All threads are forced onto Core 1 only'
      ],
      answer: 1,
      explanation: 'Returning from main() without pthread_join terminates the entire POSIX process immediately while worker threads still have unfinished work.'
    },
    {
      question: 'Why does Update Mode = Safe (Private) always produce the exact result without any data race?',
      options: [
        'Each thread updates its own private Stack variable and writes to its own Heap slot, and Main combines them only after pthread_join',
        'POSIX forbids multiple cores from running at the same time in Safe mode',
        'Threads do not read Global Data in Safe mode',
        'CPU Registers are shared across all threads in Safe mode'
      ],
      answer: 0,
      explanation: 'Because each worker accumulates in its private Stack and disjoint Heap slot, threads never overwrite each other in parallel, and Main safely totals the results during pthread_join.'
    },
    {
      question: 'In the simulation timing model (create = 1 ms, each item = 2 ms, join = 1 ms), 2 threads summing 8 items take T1 = 20 ms on 1 Core and TC = 11 ms on 2 Cores. What is the Estimated Speedup?',
      options: [
        '0.55x',
        '1.82x',
        '2.00x',
        '9.00x'
      ],
      answer: 1,
      explanation: 'T1 = 2 + 16 + 2 = 20 ms. Estimated Speedup S = T1 / TC = 20 ms / 11 ms = 1.82x.'
    },
    {
      question: 'When Threads is set to 2 and Cores is increased from 2 to 4, why does the execution time stay at 11 ms?',
      options: [
        'Only 2 worker threads exist to do the work (while Main waits in pthread_join), so Cores 3 and 4 remain Idle',
        '4-core CPUs run at half the clock speed of 2-core CPUs',
        'pthread_join fails when there are more cores than threads',
        'Global Data cannot be read by more than 2 cores'
      ],
      answer: 0,
      explanation: 'With only 2 worker threads and Main blocked in WAITING inside pthread_join, at most 2 cores have runnable threads simultaneously, leaving extra cores idle.'
    }
  ];

  var navLinks = document.querySelectorAll('.vl-nav-link');
  var tabPanes = document.querySelectorAll('.vl-tab-pane');
  var sidebar = document.getElementById('sidebar');
  var menuBtn = document.getElementById('menuBtn');
  var backdrop = document.getElementById('drawerBackdrop');
  var simFrame = document.getElementById('simFrame');

  function closeDrawer() {
    sidebar.classList.remove('drawer-open');
    backdrop.classList.remove('open');
  }

  function switchTab(tabId) {
    navLinks.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    tabPanes.forEach(function (pane) {
      pane.classList.toggle('active', pane.id === 'tab-' + tabId);
    });

    if (tabId === 'simulation') {
      document.body.classList.add('sim-fullscreen');
      sidebar.classList.remove('collapsed');
      closeDrawer();
      if (simFrame && !simFrame.getAttribute('src')) {
        simFrame.setAttribute('src', simFrame.getAttribute('data-src'));
      }
    } else {
      document.body.classList.remove('sim-fullscreen');
      closeDrawer();
    }
  }

  navLinks.forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchTab(btn.getAttribute('data-tab'));
    });
  });

  menuBtn.addEventListener('click', function () {
    if (document.body.classList.contains('sim-fullscreen')) {
      var isOpen = sidebar.classList.toggle('drawer-open');
      backdrop.classList.toggle('open', isOpen);
    } else {
      sidebar.classList.toggle('collapsed');
    }
  });

  backdrop.addEventListener('click', closeDrawer);

  function renderQuiz(containerId, prefix, questions) {
    var container = document.getElementById(containerId);
    if (!container) return;

    var html = '';
    questions.forEach(function (q, qIdx) {
      html += '<div class="quiz-item" data-qidx="' + qIdx + '">';
      html += '<div class="quiz-q">' + (qIdx + 1) + '. ' + q.question + '</div>';
      q.options.forEach(function (opt, oIdx) {
        var inputName = prefix + '_q' + qIdx;
        var inputId = inputName + '_o' + oIdx;
        html += '<label class="q-opt" for="' + inputId + '" data-oidx="' + oIdx + '">';
        html += '<input type="radio" name="' + inputName + '" id="' + inputId + '" value="' + oIdx + '">';
        html += '<span>' + opt + '</span>';
        html += '</label>';
      });
      html += '<div class="quiz-explain" id="' + prefix + '_exp_' + qIdx + '"></div>';
      html += '</div>';
    });

    html += '<div class="quiz-actions">';
    html += '<button type="button" class="vl-btn" id="' + prefix + '_submit">Submit</button>';
    html += '<button type="button" class="vl-btn vl-btn-outline" id="' + prefix + '_reset">Reset</button>';
    html += '<span class="quiz-score" id="' + prefix + '_score"></span>';
    html += '</div>';

    container.innerHTML = html;

    var submitBtn = document.getElementById(prefix + '_submit');
    var resetBtn = document.getElementById(prefix + '_reset');
    var scoreEl = document.getElementById(prefix + '_score');

    submitBtn.addEventListener('click', function () {
      var correctCount = 0;
      var items = container.querySelectorAll('.quiz-item');
      items.forEach(function (item, qIdx) {
        var q = questions[qIdx];
        var labels = item.querySelectorAll('.q-opt');
        var selectedInput = item.querySelector('input[type="radio"]:checked');
        var selectedIdx = selectedInput ? parseInt(selectedInput.value, 10) : -1;

        labels.forEach(function (lbl, oIdx) {
          lbl.classList.remove('correct', 'wrong');
          if (oIdx === q.answer) {
            lbl.classList.add('correct');
          } else if (oIdx === selectedIdx && selectedIdx !== q.answer) {
            lbl.classList.add('wrong');
          }
        });

        if (selectedIdx === q.answer) {
          correctCount += 1;
        }

        var expEl = document.getElementById(prefix + '_exp_' + qIdx);
        if (expEl) {
          expEl.textContent = 'Explanation: ' + q.explanation;
          expEl.classList.add('visible');
        }
      });

      scoreEl.textContent = 'Score: ' + correctCount + ' / ' + questions.length;
    });

    resetBtn.addEventListener('click', function () {
      var inputs = container.querySelectorAll('input[type="radio"]');
      inputs.forEach(function (inp) { inp.checked = false; });
      var labels = container.querySelectorAll('.q-opt');
      labels.forEach(function (lbl) { lbl.classList.remove('correct', 'wrong'); });
      var exps = container.querySelectorAll('.quiz-explain');
      exps.forEach(function (ex) { ex.classList.remove('visible'); ex.textContent = ''; });
      scoreEl.textContent = '';
    });
  }

  renderQuiz('pretestContainer', 'pre', PRETEST_DATA);
  renderQuiz('posttestContainer', 'post', POSTTEST_DATA);

  // Rating stars (hollow gold outline by default, fill on hover/click) and modal handlers
  var stars = document.querySelectorAll('#ratingStars .vl-star-btn');
  var currentRating = 0;
  stars.forEach(function (st) {
    st.addEventListener('mouseenter', function () {
      var hov = parseInt(st.getAttribute('data-val'), 10);
      stars.forEach(function (s) {
        s.classList.toggle('preview', parseInt(s.getAttribute('data-val'), 10) <= hov);
      });
    });
    st.addEventListener('mouseleave', function () {
      stars.forEach(function (s) { s.classList.remove('preview'); });
    });
    st.addEventListener('click', function () {
      currentRating = parseInt(st.getAttribute('data-val'), 10);
      stars.forEach(function (s) {
        s.classList.toggle('active', parseInt(s.getAttribute('data-val'), 10) <= currentRating);
      });
    });
  });

  var overlay = document.getElementById('modalOverlay');
  var mTitle = document.getElementById('modalTitle');
  var mDesc = document.getElementById('modalDesc');
  var mInput = document.getElementById('modalInput');

  document.getElementById('rateMeBtn').addEventListener('click', function () {
    mTitle.textContent = 'Rate Threads and Multithreaded Execution';
    mDesc.textContent = (currentRating > 0 ? ('Selected Rating: ' + currentRating + ' / 5 stars. ') : 'Click the stars to select a rating or ') + 'add optional comments:';
    mInput.value = '';
    overlay.classList.add('open');
  });

  document.getElementById('reportBugBtn').addEventListener('click', function () {
    mTitle.textContent = 'Report a Bug';
    mDesc.textContent = 'Describe any issue noticed in this Virtual Lab experiment:';
    mInput.value = '';
    overlay.classList.add('open');
  });

  document.getElementById('modalCancel').addEventListener('click', function () {
    overlay.classList.remove('open');
  });

  document.getElementById('modalSubmit').addEventListener('click', function () {
    mDesc.textContent = 'Thank you! Your response has been recorded locally.';
    setTimeout(function () { overlay.classList.remove('open'); }, 650);
  });
})();
