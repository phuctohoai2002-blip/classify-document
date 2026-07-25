/* ==========================================================
   KNOWLEDGE VAULT
========================================================== */

"use strict";

/* ==========================================================
   APP STATE
========================================================== */

const state = {

    bookmarks: [

        {
            id: 1,
            title: "OpenAI Agents SDK",
            url: "https://openai.com",
            domain: "openai.com",
            topic: "Programming",
            tags: ["AI", "Python", "Agent"],
            description: "SDK for building AI agents.",
            source: "telegram",
            createdAt: "2 hours ago"
        },

        {
            id: 2,
            title: "Vercel Documentation",
            url: "https://vercel.com",
            domain: "vercel.com",
            topic: "Programming",
            tags: ["Hosting", "Deploy"],
            description: "Deploy static websites.",
            source: "web",
            createdAt: "Yesterday"
        }

    ]

};


/* ==========================================================
   DOM
========================================================== */

const bookmarkGrid = document.querySelector("#bookmarkGrid");

const modal = document.querySelector("#bookmarkModal");

const openModalBtn = document.querySelector("#openModal");

const closeModalBtn = document.querySelector("#closeModal");

const cancelBtn = document.querySelector("#cancelButton");

const saveBtn = document.querySelector("#saveBookmark");

const searchInput = document.querySelector("#searchInput");


/* ==========================================================
   RENDER
========================================================== */

function renderBookmarks(data){

    bookmarkGrid.innerHTML = "";

    data.forEach(bookmark=>{

        const badge =
            bookmark.source === "telegram"
            ? "Telegram"
            : "Web";

        const badgeClass =
            bookmark.source;

        bookmarkGrid.innerHTML += `

        <article class="bookmark-card">

            <div class="card-top">

                <div>

                    <h3>${bookmark.title}</h3>

                    <small>${bookmark.domain}</small>

                </div>

                <span class="badge ${badgeClass}">

                    ${badge}

                </span>

            </div>

            <p>

                ${bookmark.description}

            </p>

            <div class="card-tags">

                ${bookmark.tags.map(tag=>`

                    <span>${tag}</span>

                `).join("")}

            </div>

            <div class="card-footer">

                <span>

                    ${bookmark.topic}

                </span>

                <span>

                    ${bookmark.createdAt}

                </span>

            </div>

        </article>

        `;

    });

}


/* ==========================================================
   MODAL
========================================================== */

function openModal(){

    modal.classList.remove("hidden");

}

function closeModal(){

    modal.classList.add("hidden");

}


/* ==========================================================
   SEARCH
========================================================== */

function search(keyword){

    keyword = keyword.toLowerCase();

    const result = state.bookmarks.filter(bookmark=>{

        return (

            bookmark.title
                .toLowerCase()
                .includes(keyword)

            ||

            bookmark.description
                .toLowerCase()
                .includes(keyword)

            ||

            bookmark.topic
                .toLowerCase()
                .includes(keyword)

            ||

            bookmark.tags
                .join(" ")
                .toLowerCase()
                .includes(keyword)

        );

    });

    renderBookmarks(result);

}


/* ==========================================================
   ADD BOOKMARK
========================================================== */

function saveBookmark(){

    const url =
        document.querySelector("#bookmarkUrl").value;

    const title =
        document.querySelector("#bookmarkTitle").value;

    const topic =
        document.querySelector("#bookmarkTopic").value;

    const tags =
        document.querySelector("#bookmarkTags")
        .value
        .split(",")
        .map(item=>item.trim())
        .filter(Boolean);

    const description =
        document.querySelector("#bookmarkDescription").value;

    if(!url){

        alert("URL is required.");

        return;

    }

    const domain = new URL(url).hostname;

    state.bookmarks.unshift({

        id: Date.now(),

        url,

        title: title || domain,

        domain,

        topic,

        tags,

        description,

        source: "web",

        createdAt: "Just now"

    });

    renderBookmarks(state.bookmarks);

    closeModal();

    clearForm();

}


/* ==========================================================
   CLEAR FORM
========================================================== */

function clearForm(){

    document.querySelector("#bookmarkUrl").value = "";

    document.querySelector("#bookmarkTitle").value = "";

    document.querySelector("#bookmarkTags").value = "";

    document.querySelector("#bookmarkDescription").value = "";

}


/* ==========================================================
   EVENTS
========================================================== */

openModalBtn.addEventListener(

    "click",

    openModal

);

closeModalBtn.addEventListener(

    "click",

    closeModal

);

cancelBtn.addEventListener(

    "click",

    closeModal

);

saveBtn.addEventListener(

    "click",

    saveBookmark

);

searchInput.addEventListener(

    "input",

    e=>{

        search(e.target.value);

    }

);

window.addEventListener(

    "click",

    e=>{

        if(e.target===modal){

            closeModal();

        }

    }

);


/* ==========================================================
   INIT
========================================================== */

function init(){

    renderBookmarks(

        state.bookmarks

    );

}

init();